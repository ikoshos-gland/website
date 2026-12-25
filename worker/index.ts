// Lundo: the RAG chatbot behind /api/*. Everything else is served from static
// assets (the React site). Same response shapes as the old Azure Functions
// backend, so hooks/useRagChat.ts is unchanged.
//
// Pipeline per question:
//   1. route    : one fast LLM call (gpt-oss on Cerebras) plans the turn: English
//                 KB query, TR/DE/EN keywords, web yes/no + web query, answer language
//   2. retrieve : hybrid = dense (bge-m3 -> Vectorize) + keyword (D1 FTS5 BM25),
//                 fused with reciprocal rank fusion
//   3. rerank   : bge-reranker-base cross-encoder, blended with the fused rank
//   4. answer   : OpenRouter, GLM 5.3 Flash first (then DeepSeek, Gemini), free models as
//                 fallback; the pinned profile is always in the prompt, retrieved
//                 chunks are numbered [n], answer language is detected in code
//
// Corpus is built locally (scripts/lundo_build_corpus.py) and pushed through
// POST /api/admin/ingest (scripts/lundo_ingest.py).

interface Env {
  ASSETS: Fetcher;
  AI: Ai;
  VECTORIZE: VectorizeIndex;
  DB: D1Database;
  CHAT_LIMIT?: RateLimit;
  OPENROUTER_API_KEY: string;
  ADMIN_TOKEN: string;
  TAVILY_API_KEY?: string;
}

interface Chunk {
  id: string;
  doc: string;
  title: string;
  section: string;
  url: string;
  lang: string;
  text: string;
  // LLM-written English situating sentence + TR/DE/EN keywords (contextual
  // retrieval). Used for embedding, BM25 and rerank only, never shown to the answerer.
  context?: string;
}

type Msg = { role: 'user' | 'assistant'; content: string };

const EMBED_MODEL = '@cf/baai/bge-m3';
const RERANK_MODEL = '@cf/baai/bge-reranker-base';
// Tried in order; a model that errors or returns empty content falls through
// to the next. (qwen3.8 on the free tier dropped Turkish letters like ğ/ç.)
// Spread across providers: free models get rate-limited upstream one at a time.
// `openrouter/free` is OpenRouter's router to whatever free model is available.
// Paid models first (OpenRouter credit, ~$0.0015 per question). Chosen with
// scripts/lundo_compare_models.py on hallucination probes (2026-09-23):
// glm-5.3-flash, deepseek-v4.1-flash and gemini-3.8-flash made nothing up;
// gpt-oss-120b on Cerebras was fastest but kept inventing a birthplace.
// `:nitro` routes to the highest-throughput provider. Free models come last.
const PAID_MODEL = 'z-ai/glm-5.3-flash';
// DeepSeek's top model; the `~...-latest` alias follows the newest Pro release.
const ANSWER_MODELS = [
  '~deepseek/deepseek-pro-latest',
  PAID_MODEL,
  'deepseek/deepseek-v4.1-flash:nitro',
  'google/gemini-3.8-flash',
  'nvidia/nemotron-3-super-120b-a12b:free',
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'qwen/qwen3.8-27b:free',
  'openrouter/free',
];
const TOP_K = 7;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    try {
      if (url.pathname === '/api/health') {
        return json({ status: env.OPENROUTER_API_KEY ? 'healthy' : 'unconfigured' });
      }
      if (url.pathname === '/api/admin/ingest' && request.method === 'POST') {
        return await ingest(request, env);
      }
      // Admin-only raw completion, used offline by the eval judge and the
      // contextual-retrieval builder so the OpenRouter key never leaves the Worker.
      if (url.pathname === '/api/admin/complete' && request.method === 'POST') {
        if (!env.ADMIN_TOKEN || request.headers.get('authorization') !== `Bearer ${env.ADMIN_TOKEN}`) {
          return json({ error: 'Unauthorized' }, 401);
        }
        const b = (await request.json()) as { models: string[]; messages: unknown[]; max_tokens?: number };
        return json({ text: await openrouter(env, b.models, b.messages, b.max_tokens ?? 400) });
      }
      if (request.method !== 'POST') return json({ error: 'Not found' }, 404);

      const isAdmin = !!env.ADMIN_TOKEN && request.headers.get('authorization') === `Bearer ${env.ADMIN_TOKEN}`;
      if (env.CHAT_LIMIT && !isAdmin) {
        const ip = request.headers.get('cf-connecting-ip') ?? 'anon';
        const { success } = await env.CHAT_LIMIT.limit({ key: ip });
        if (!success) {
          return new Response(JSON.stringify({ error: 'Too many requests' }), {
            status: 429,
            headers: { 'content-type': 'application/json', 'retry-after': '60' },
          });
        }
      }

      const body = (await request.json()) as {
        message?: string;
        query?: string;
        conversation_history?: Msg[];
        model?: string;
      };
      // Admin-only: force one answer model, for comparing models on the same questions.
      const models = isAdmin && body.model ? [body.model] : ANSWER_MODELS;
      const question = (body.message ?? body.query ?? '').toString().slice(0, 2000).trim();
      if (!question) return json({ error: 'Empty message' }, 400);
      const history = (body.conversation_history ?? []).slice(-6);

      if (url.pathname === '/api/search') {
        const { chunks, debug } = await retrieve(env, question, question);
        return json({ results: chunks.map(toCitation), debug });
      }

      const result = await answer(env, question, history, models);
      if (url.pathname === '/api/agent-stream') {
        return json({
          events: [
            { type: 'status', tool: 'search', message: `Searched: ${result.searchQuery}` },
            { type: 'response', answer: result.answer, citations: result.citations },
          ],
        });
      }
      return json({ answer: result.answer, citations: result.citations, ...(isAdmin ? { debug: result.debug } : {}) });
    } catch (err) {
      console.error(err);
      return json({ error: 'Lundo is having trouble right now. Please try again.' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

// ---------------------------------------------------------------- answering

async function answer(env: Env, question: string, history: Msg[], models = ANSWER_MODELS) {
  const plan = await route(env, question, history);
  const web = plan.web && !!env.TAVILY_API_KEY;
  const searchQuery = plan.kbQuery;
  const [{ chunks }, profile, webResults] = await Promise.all([
    retrieve(env, searchQuery, question, plan.keywords),
    env.DB.prepare("SELECT text FROM chunks WHERE doc IN ('profile', 'posts') ORDER BY doc, id").all<{ text: string }>(),
    web ? tavily(env, plan.webQuery) : Promise.resolve([] as Link[]),
  ]);

  const profileText = profile.results.map((r) => r.text).join('\n\n');
  // Web results continue the numbering after the knowledge-base chunks.
  const context = [
    ...chunks.map((c, i) => `[${i + 1}] ${c.title}${c.section ? ` > ${c.section}` : ''}\n${c.text}`),
    ...webResults.map((w, j) => `[${chunks.length + j + 1}] Web: ${w.title} (${w.url})\n${w.content}`),
  ].join('\n\n---\n\n');

  const lang = plan.lang;
  const webRule = webResults.length
    ? `- You searched the web for this question (Lundo has a web search tool): SOURCES marked "Web" are the fresh results. Never say you cannot search the web. Use them for news and the state of the field, copying dates and numbers exactly as the source gives them. Anything about Mert himself still comes only from the PROFILE and his own sources.\n`
    : `- No web search was run for this question. Never say you cannot search the internet: if the sources do not cover a general or recent topic, say so and invite the user to ask again with "search the web" (Turkish: "internette ara").\n`;
  const system = `You are Lundo, the assistant on Mert Koca's personal website (mertoshi.online).
You answer questions about Mert: his research (expansion microscopy, connectomics, neuron segmentation), his thesis, publications, blog posts, projects and background, and questions about those research fields.

Rules:
${webRule}
- Use ONLY the PROFILE and the numbered SOURCES below. The PROFILE is a full, reliable source: answer directly from it (datasets, numbers, dates, people) without needing a numbered source. If neither contains the answer, say you don't know and suggest contacting Mert. Never invent facts, numbers, dates or publications.
- The PROFILE is the authority on what Mert himself did. The thesis and blog SOURCES also describe other researchers' work (literature, methods in general); never present that as Mert's own work unless the source says he did it. When asked what Mert used, did or achieved, list only what the PROFILE states, and describe other methods from the sources only as background ("his thesis also reviews ...").
- Cite the sources you use inline as [1], [2]. Do not cite the profile.
- Write your whole answer in ${lang}, even when the sources are in another language. Refer to Mert in the third person.
- Be concise and concrete; explain technical terms briefly for non-experts.

PROFILE
${profileText}

SOURCES
${context || '(no matching sources)'}`;

  const messages = [
    { role: 'system', content: system },
    ...history.map((m) => ({ role: m.role, content: m.content.slice(0, 2000) })),
    // Restating the language rule next to the question: models otherwise drift
    // to the language of the (mostly English/German) sources.
    { role: 'user', content: `${question}\n\n(Answer in ${lang}.)` },
  ];
  const raw = await openrouter(env, models, messages, 900);
  // Some models write 【3】 or cite the profile; normalise to [3] and drop the rest.
  const text = raw
    .replace(/【\s*(\d+)\s*】/g, '[$1]')
    .replace(/\s*【[^】]*】/g, '')
    .replace(/\s*[[(](?:profile|PROFILE|Profile|profil|Profil)[\])]/g, '');

  // [2] and grouped forms like [1, 3] or [1][2]
  const cited = new Set(
    [...text.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)].flatMap((m) => m[1].split(',').map((n) => Number(n) - 1)),
  );
  const used = chunks.filter((_, i) => cited.has(i));
  const usedWeb = webResults.filter((_, j) => cited.has(chunks.length + j));
  return {
    answer: text,
    citations: [...used.map(toCitation), ...usedWeb],
    searchQuery: web ? `${searchQuery} (+ web)` : searchQuery,
    debug: { ...plan, docs: chunks.map((c) => c.doc), webResults: webResults.length },
  };
}

type Link = { title: string; content: string; url: string };

// Tavily web search (free dev tier, 1000 searches/month) with the English query
// from rewrite(); searching the raw Turkish text returned unrelated companies.
async function tavily(env: Env, query: string): Promise<Link[]> {
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.TAVILY_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        query,
        max_results: 5,
        search_depth: 'basic',
        topic: 'general',
        exclude_domains: ['instagram.com', 'facebook.com', 'x.com', 'twitter.com', 'tiktok.com', 'linkedin.com'],
      }),
    });
    if (!res.ok) throw new Error(`Tavily ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { results?: { title: string; url: string; content: string }[] };
    return (data.results ?? []).map((r) => ({ title: r.title, url: r.url, content: r.content.slice(0, 800) }));
  } catch (e) {
    console.warn('web search failed', String(e));
    return [];
  }
}

// Web search only for questions about news or the current state of the field.
// Phrases, not single words: "son blog yazısı" is about the site, "son
// gelişmeler" is not.
function needsWeb(text: string): boolean {
  const t = text.toLowerCase();
  return /\b20(2[5-9]|3\d)\b/.test(t) ||
    /(son gelişme|son durum|son haber|güncel|yeni gelişme|haberler|en yeni|latest (news|development|advance|research|paper)|recent (advance|development|news|paper|progress)|state of the art|news about|neueste|aktuelle? (entwicklung|forschung|stand)|neuigkeiten)/.test(t) ||
    // Explicit requests to search: "internette ara", "web'de araştır", "search the web", "google it", "im Internet suchen".
    /(internet|web|online|google|çevrimiçi)\S*\s*(\S+\s+)?(ara|araş|bak|search|look|such|recherch)|(search|look up|google|suche|recherchiere)\s+(the\s+)?(web|internet|online|for)|\bgoogle(la|a)?\b/.test(t);
}

// Cheap heuristic for the three site languages; models follow an explicit
// "Answer in X" far more reliably than "the language of the question".
function detectLanguage(text: string): 'Turkish' | 'German' | 'English' {
  const t = text.toLowerCase();
  const words = t.match(/[\p{L}]+/gu) ?? [];
  const count = (list: string[]) => words.filter((w) => list.includes(w)).length;
  const tr = count(['ne', 'nedir', 'nasıl', 'neden', 'niye', 'hangi', 'mi', 'mı', 'mu', 'mü', 've', 'bir', 'bu', 'şu',
    'kim', 'kaç', 'için', 'ile', 'var', 'yok', 'peki', 'onun', 'hakkında', 'nerede', 'değil']);
  const de = count(['der', 'die', 'das', 'und', 'ist', 'hat', 'welche', 'welcher', 'welches', 'wie', 'warum',
    'worum', 'wer', 'wann', 'nicht', 'ein', 'eine', 'er', 'sein', 'seine', 'seiner', 'seinem', 'es', 'geht',
    'gibt', 'mit', 'für', 'über', 'bei', 'von', 'zu', 'im', 'dem', 'den', 'des', 'ich', 'arbeit', 'hat']);
  if (/[ğşı]/.test(t) || tr > de) return 'Turkish';
  if (/[ßä]/.test(t) || de > 0) return 'German'; // not ö/ü: Turkish has them too
  return 'English';
}

type Lang = 'Turkish' | 'German' | 'English';
type Plan = { kbQuery: string; keywords: string; web: boolean; webQuery: string; lang: Lang; router: string };

const ROUTER_MODELS = ['openai/gpt-oss-120b', PAID_MODEL, 'deepseek/deepseek-v4.1-flash:nitro'];
const LANGS: Record<string, Lang> = { tr: 'Turkish', de: 'German', en: 'English' };

// One fast LLM call plans the whole turn: an English knowledge-base query,
// multilingual keywords for BM25 (the corpus mixes German, Turkish and English),
// whether to search the web and with what query, and the answer language.
// Replaces the regex/word-list heuristics, which stay only as the fallback.
async function route(env: Env, question: string, history: Msg[]): Promise<Plan> {
  const convo = history.map((m) => `${m.role}: ${m.content.slice(0, 400)}`).join('\n');
  const today = new Date().toISOString().slice(0, 10);
  const prompt = `Today is ${today}. You route questions for Lundo, the assistant on Mert Koca's personal website. Its knowledge base holds Mert's profile/CV, his blog (expansion microscopy lab protocols, TRUBA/SLURM guide, connectomics intro, Gaussian processes, MDX guide), his German bachelor thesis (expansion microscopy, FFN vs LSD neuron segmentation) and his book chapter on molecular crowding.

Conversation so far:
${convo || '(none)'}

Last user message: ${question}

Return ONLY this JSON:
{"kb_query": "<standalone English search query for the knowledge base; resolve pronouns from the conversation>",
 "keywords": "<6-12 key terms for keyword search, each in English, German AND Turkish where they differ>",
 "web": <true|false>,
 "web_query": "<English web search query with enough context to be unambiguous (e.g. 'FlyWire Drosophila connectome news 2026'), or empty>",
 "lang": "<tr|de|en: language of the last user message>"}

Set "web": true when the user asks to search the internet/web/online (in any language), asks about news, recent or current developments, events or anything time-sensitive, or follows up on such a question. Questions about Mert himself, his work, thesis, blog or chapter are answered from the knowledge base: "web": false.`;
  try {
    const raw = await openrouter(env, ROUTER_MODELS, [{ role: 'user', content: prompt }], 250);
    const j = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) as Record<string, unknown>;
    const kbQuery = String(j.kb_query ?? '').trim() || question;
    return {
      kbQuery: kbQuery.slice(0, 300),
      keywords: String(j.keywords ?? '').slice(0, 400),
      web: j.web === true,
      webQuery: (String(j.web_query ?? '').trim() || kbQuery).slice(0, 300),
      lang: LANGS[String(j.lang ?? '').toLowerCase()] ?? detectLanguage(question),
      router: 'llm',
    };
  } catch (e) {
    console.warn('router failed, using heuristics', String(e));
    const lastUser = [...history].reverse().find((m) => m.role === 'user')?.content ?? '';
    return {
      kbQuery: question,
      keywords: '',
      web: needsWeb(question) || needsWeb(lastUser),
      webQuery: question,
      lang: detectLanguage(question),
      router: 'fallback',
    };
  }
}

async function openrouter(env: Env, models: string[], messages: unknown[], maxTokens: number): Promise<string> {
  let last: unknown = null;
  for (const model of models) {
    try {
      const text = await openrouterOnce(env, model, messages, maxTokens);
      if (text) return text;
      last = `${model}: empty content`;
    } catch (e) {
      last = e;
    }
    console.warn('openrouter fallthrough', String(last));
  }
  throw new Error(`All models failed: ${String(last)}`);
}

async function openrouterOnce(env: Env, model: string, messages: unknown[], maxTokens: number): Promise<string> {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      'content-type': 'application/json',
      'http-referer': 'https://mertoshi.online',
      'x-title': 'Lundo (mertoshi.online)',
    },
    body: JSON.stringify(
      !model.endsWith(':free') && model !== 'openrouter/free'
        ? {
            // Paid models: several (Gemini, GLM) refuse to run with reasoning
            // off, so allow a short hidden reasoning pass and leave headroom in
            // max_tokens for the answer itself. gpt-oss is pinned to Cerebras.
            model,
            messages,
            max_tokens: maxTokens + 1000,
            temperature: 0.2,
            reasoning: { effort: 'low', exclude: true },
            ...(model === 'openai/gpt-oss-120b' ? { provider: { order: ['cerebras'], allow_fallbacks: false } } : {}),
          }
        : {
            model,
            messages,
            max_tokens: maxTokens,
            temperature: 0.2,
            // Hidden reasoning would eat max_tokens and leave content empty.
            reasoning: { enabled: false },
          },
    ),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[] };
  console.log('openrouter', data.model);
  const text = data.choices?.[0]?.message?.content ?? '';
  return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

// ---------------------------------------------------------------- retrieval

async function retrieve(env: Env, searchQuery: string, original: string, keywords = "") {
  const queries = searchQuery === original ? [searchQuery] : [searchQuery, original];
  const emb = (await env.AI.run(EMBED_MODEL, { text: queries })) as { data: number[][] };

  const [denseLists, sparse] = await Promise.all([
    Promise.all(emb.data.map((v) => env.VECTORIZE.query(v, { topK: 15 }))),
    keywordSearch(env, `${searchQuery} ${keywords} ${original}`),
  ]);

  // Reciprocal rank fusion over every ranked list.
  const rrf = new Map<string, number>();
  const add = (ids: string[]) => ids.forEach((id, r) => rrf.set(id, (rrf.get(id) ?? 0) + 1 / (60 + r)));
  denseLists.forEach((l) => add(l.matches.map((m) => m.id)));
  add(sparse);

  const candidates = [...rrf.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);
  if (!candidates.length) return { chunks: [] as Chunk[], debug: [] };

  const ids = candidates.map(([id]) => id);
  const rows = await env.DB.prepare(
    `SELECT * FROM chunks WHERE id IN (${ids.map(() => '?').join(',')}) AND doc NOT IN ('profile', 'posts')`,
  )
    .bind(...ids)
    .all<Chunk>();
  const byId = new Map(rows.results.map((r) => [r.id, r]));
  const pool = candidates.filter(([id]) => byId.has(id));
  if (!pool.length) return { chunks: [] as Chunk[], debug: [] };

  // Cross-encoder rerank. The reranker is English-centric, so blend its score
  // with the (language-neutral) fused rank instead of trusting it alone.
  let rerank = new Map<number, number>();
  try {
    // `query` is required by the model but missing from the generated types.
    const input = {
      query: searchQuery,
      contexts: pool.map(([id]) => {
        const c = byId.get(id)!;
        return { text: `${c.title}. ${c.context ? `${c.context} ` : ''}${c.text}`.slice(0, 2400) };
      }),
    } as Ai_Cf_Baai_Bge_Reranker_Base_Input;
    const rr = (await env.AI.run(RERANK_MODEL, input)) as { response?: { id: number; score: number }[] };
    rerank = new Map((rr.response ?? []).map((r) => [r.id, r.score]));
  } catch (e) {
    console.warn('rerank failed', e);
  }
  const maxRrf = pool[0][1];
  const scored = pool.map(([id, s], i) => {
    // Workers AI returns the reranker score already squashed to 0..1.
    const rerankProb = rerank.get(i) ?? 0;
    const parts = { fused: +(s / maxRrf).toFixed(3), rerank: +rerankProb.toFixed(3) };
    return { chunk: byId.get(id)!, score: 0.5 * parts.fused + 0.5 * parts.rerank, parts };
  });
  scored.sort((a, b) => b.score - a.score);

  // Keep at most 3 chunks per document so one long source can't crowd out the rest.
  const perDoc = new Map<string, number>();
  const chunks: Chunk[] = [];
  for (const { chunk } of scored) {
    const n = perDoc.get(chunk.doc) ?? 0;
    if (n >= 3) continue;
    perDoc.set(chunk.doc, n + 1);
    chunks.push(chunk);
    if (chunks.length >= TOP_K) break;
  }
  const debug = scored.slice(0, 12).map((s) => ({ doc: s.chunk.doc, section: s.chunk.section, ...s.parts }));
  return { chunks, debug };
}

async function keywordSearch(env: Env, text: string): Promise<string[]> {
  const terms = [...new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])].slice(0, 40);
  if (!terms.length) return [];
  const match = terms.map((t) => `"${t}"`).join(' OR ');
  const rows = await env.DB.prepare(
    'SELECT id FROM chunks_fts WHERE chunks_fts MATCH ? ORDER BY bm25(chunks_fts) LIMIT 15',
  )
    .bind(match)
    .all<{ id: string }>();
  return rows.results.map((r) => r.id);
}

function toCitation(c: Chunk) {
  return {
    title: c.section ? `${c.title} · ${c.section}` : c.title,
    content: c.text.slice(0, 400),
    url: c.url || undefined,
  };
}

// ---------------------------------------------------------------- ingestion

async function ingest(request: Request, env: Env): Promise<Response> {
  if (!env.ADMIN_TOKEN || request.headers.get('authorization') !== `Bearer ${env.ADMIN_TOKEN}`) {
    return json({ error: 'Unauthorized' }, 401);
  }
  const { chunks, reset } = (await request.json()) as { chunks: Chunk[]; reset?: boolean };

  if (reset) {
    const old = await env.DB.prepare('SELECT id FROM chunks').all<{ id: string }>().catch(() => ({ results: [] }));
    const oldIds = old.results.map((r) => (r as { id: string }).id);
    // Vectorize accepts at most 100 ids per delete.
    for (let i = 0; i < oldIds.length; i += 100) await env.VECTORIZE.deleteByIds(oldIds.slice(i, i + 100));
    // Drop rather than empty, so schema changes (e.g. the context column) apply.
    await env.DB.batch([env.DB.prepare('DROP TABLE IF EXISTS chunks'), env.DB.prepare('DROP TABLE IF EXISTS chunks_fts')]);
  }
  await env.DB.batch([
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS chunks (id TEXT PRIMARY KEY, doc TEXT, title TEXT, section TEXT, url TEXT, lang TEXT, text TEXT, context TEXT)',
    ),
    env.DB.prepare(
      "CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(id UNINDEXED, title, section, context, text, tokenize='unicode61 remove_diacritics 2')",
    ),
  ]);
  if (!chunks?.length) return json({ ok: true, inserted: 0 });

  const emb = (await env.AI.run(EMBED_MODEL, {
    text: chunks.map((c) => `${c.title}${c.section ? ` > ${c.section}` : ''}\n${c.context ? `${c.context}\n` : ''}${c.text}`),
  })) as { data: number[][] };

  await env.VECTORIZE.upsert(chunks.map((c, i) => ({ id: c.id, values: emb.data[i], metadata: { doc: c.doc } })));
  await env.DB.batch(
    chunks.flatMap((c) => [
      env.DB.prepare('INSERT OR REPLACE INTO chunks VALUES (?,?,?,?,?,?,?,?)').bind(
        c.id, c.doc, c.title, c.section, c.url, c.lang, c.text, c.context ?? '',
      ),
      env.DB.prepare('DELETE FROM chunks_fts WHERE id = ?').bind(c.id),
      env.DB.prepare('INSERT INTO chunks_fts (id, title, section, context, text) VALUES (?,?,?,?,?)').bind(
        c.id, c.title, c.section, c.context ?? '', c.text,
      ),
    ]),
  );
  return json({ ok: true, inserted: chunks.length });
}
