// What the map lights, and in which order. Pure logic on graph.json: no drawing, no page, so it is tested in Node.
// A topic is a hub node with at least five papers. Its title walks the map: each next topic is related to the one before.
// Topics whose first paper to read cannot be told from citations alone (checked by hand, December 2026)
const FOUNDING = { ExSeq: '2021-alon-expansion-sequencing-spatially-precise-situ-8329a0', ExR: '2022-sarkar-revealing-nanostructures-brain-tissue-via', 'ONE microscopy': '2024-shaib-one-step-nanoscale-expansion-microscopy-8fb82b', 'Expansion method validation': '2019-pesce-measuring-expansion-from-macro-nanoscale-ek42b6',
  'Ex-SMLM': '2020-zwettler-molecular-resolution-imaging-post-labeling', 'Actin myosin nanoscale': '2025-huang-visualization-actin-through-expansion-microscopy', Glia: '2023-haak-visualization-the-membrane-surface-and' };
// The founding protocols and the thousandfold gel, named on the map while it forms; years come from the paper records
const MILESTONES = [['ExM', '2015-chen-expansion-microscopy'], ['proExM', '2016-tillberg-protein-retention-expansion-microscopy-cells'], ['ExFISH', '2016-chen-nanoscale-imaging-rna-with-expansion'], ['MAP', '2016-ku-multiplexed-and-scalable-super-resolution'], ['iExM', '2017-chang-iterative-expansion-microscopy'], ['ExPath', '2017-zhao-nanoscale-imaging-clinical-specimens-using'],
  ['X10', '2018-truckenbrodt-x10-expansion-microscopy-enables-25nm-8be641'], ['U-ExM', '2018-gambarotto-imaging-cellular-ultrastructures-using-expansion'], ['ExLLSM', '2019-gao-cortical-column-and-whole-brain-81bf12'], ['pan-ExM', '2020-msaad-light-microscopy-proteins-their-ultrastructural-8c6ef6'], ['LR-ExM', '2021-shi-label-retention-expansion-microscopy-8cf9ab'], ['ExSeq', '2021-alon-expansion-sequencing-spatially-precise-situ-8329a0'],
  ['TREx', '2022-damstra-visualizing-cellular-and-tissue-ultrastructure'], ['ExR', '2022-sarkar-revealing-nanostructures-brain-tissue-via'], ['Magnify', '2023-klimas-magnify-universal-molecular-anchoring-strategy-8e93d9'], ['iU-ExM', '2023-louvel-exm-nanoscopy-organelles-and-tissues-8e821e'], ['ONE', '2024-shaib-one-step-nanoscale-expansion-microscopy-8fb82b'], ['20× ExM', '2024-mitchell-wang-single-shot-fold-expansion-microscopy'], ['LICONN', '2025-tavakoli-light-microscopy-based-connectomic-reconstruction'],
  // 2026: picked by hand, not by citations; it closes the opening
  ['1000ExM', '2026-hu-thousandfold-expansion-microscopy']];
const PREPRINT = /^10\.(1101|21203|64898|20944|26434|48550)\//;
const FEW = 5, CAP = 60, EXTRA = 14, JUMP = 5;
const median = a => { a = [...a].sort((x, y) => x - y); return a[a.length >> 1] };
const flat = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const wordsOf = s => [...new Set(flat(s).match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) || [])].flatMap(w => w.includes('-') ? [w, ...w.split('-')] : [w]).map(w => w.length > 4 ? w.replace(/(?<!s)s$/, '') : w).filter(w => w.length > 2);

export function makeTour(G, random = Math.random) {
  const N = G.nodes, np = G.n, general = new Set(G.genel), far = (a, b) => Math.hypot(N[a][7] - N[b][7], N[a][8] - N[b][8]);
  const cites = Array.from({ length: np }, () => []), citedBy = Array.from({ length: np }, () => []), members = Array.from({ length: N.length - np }, () => []);
  for (const [a, b] of G.cites) { cites[a].push(b); citedBy[b].push(a) }
  for (const [a, h] of G.topics) members[h - np].push(a);
  const near = i => [...cites[i], ...citedBy[i]], year = i => N[i][4] || 9999;

  // Title place: the member whose fellow members sit closest around it
  const T = members.map((u, j) => {
    const h = j + np; if (u.length < FEW || general.has(h) || /^(human|mouse|rat)$/i.test(N[h][2])) return null;
    const [spread, m] = u.map(a => [median(u.map(i => far(i, a))), a]).sort((a, b) => a[0] - b[0])[0];
    return { j: h, x: N[m][7], y: N[m][8], p: Math.sqrt(u.length) / (spread + .12), papers: u, extra: [] };
  }).filter(Boolean).sort((a, b) => b.p - a.p);
  const n = T.length, of = Array.from({ length: np }, () => []); T.forEach((t, k) => { for (const i of t.papers) of[i].push(k) });

  // Papers without a title of their own join the topics they are linked to by citation; without any such link, the nearest one on the map
  const covered = [...Array(np).keys()].filter(i => of[i].length);
  if (n) for (let i = 0; i < np; i++) if (!of[i].length) {
    const c = new Set(near(i).flatMap(b => of[b])); if (!c.size) { let best = covered[0]; for (const b of covered) if (far(i, b) < far(i, best)) best = b; c.add(of[best][0]) }
    for (const k of c) T[k].extra.push(i);
  }

  // How related two topics are: shared papers (double) and citations between them, corrected for size
  const R = new Float32Array(n * n), add = (x, y, v) => { if (x !== y) { R[x * n + y] += v; R[y * n + x] += v } };
  for (const k of of) for (let a = 0; a < k.length; a++) for (let b = a + 1; b < k.length; b++) add(k[a], k[b], 2);
  for (const [a, b] of G.cites) for (const x of of[a]) for (const y of of[b]) add(x, y, 1);
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) R[x * n + y] /= Math.sqrt(T[x].papers.length * T[y].papers.length);

  // The library can hold a preprint and its journal version as two records: prefer the journal
  const byId = new Map(N.slice(0, np).map((r, i) => [r[0], i])), same = new Map(); for (let i = 0; i < np; i++) { const k = flat(N[i][2]).replace(/[^a-z0-9]/g, ''); same.set(k, [...(same.get(k) || []), i]) }
  const published = i => PREPRINT.test(N[i][1] || '') ? same.get(flat(N[i][2]).replace(/[^a-z0-9]/g, '')).find(b => N[b][1] && !PREPRINT.test(N[b][1])) ?? i : i;

  // The paper to start with for a topic: cited by the topic's own papers, about the topic by its title, and not merely cited by everybody
  const best = t => {
    if (t.best != null) return t.best; const S = new Set(t.papers), name = wordsOf(N[t.j][2]);
    const score = i => { const w = new Set(wordsOf(N[i][2])), hit = name.filter(x => w.has(x)).length / Math.max(name.length, 1), own = citedBy[i].filter(a => S.has(a)).length;
return 1.2 * hit + 1.3 * Math.log1p(own) + .2 * Math.log1p(citedBy[i].length) };
    const i = byId.get(FOUNDING[N[t.j][2]]) ?? t.papers.map(i => [score(i), i]).sort((a, b) => b[0] - a[0] || b[1] - a[1])[0][1];
    return t.best = published(i);
  };

  // The walk. `lit` = step at which a paper was last lit, `seen` = step at which a title was last shown.
  const lit = new Int32Array(np).fill(-999), seen = new Int32Array(n).fill(-999); let step = 0, last = -1;
  const oldest = (a, k) => a.map(i => [lit[i], random(), i]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).slice(0, k).map(x => x[2]);
  // free(topic) -> null if its title would overlap an open one, else the distance to the open titles
  function next(free = () => 1) {
    step++; const jump = last < 0 || step % JUMP === 0, top = last < 0 ? 1 : Math.max(...R.subarray(last * n, last * n + n), 1e-6); let k = -1, high = -1;
    for (let c = 0; c < n; c++) {
      const age = step - seen[c]; if (c === last || age < n * .6) continue; const d = free(T[c]); if (d == null) continue;
      const all = T[c].papers.length + T[c].extra.length, fresh = [...T[c].papers, ...T[c].extra].filter(i => step - lit[i] > n).length / all;
      const s = (jump ? 0 : 1.4 * R[last * n + c] / top) + .7 * fresh + .5 * Math.min(age / n, 2) + (jump ? .8 : .25) * Math.min(d, 1) + .15 * random();
      if (s > high) { high = s; k = c }
    }
    if (k < 0) { step--; return null }
    const t = T[k], from = last, papers = oldest(t.papers, CAP).sort((a, b) => year(a) - year(b)), extra = oldest(t.extra, EXTRA);
    // Citations that carry the light over from the topic before
    const bridge = []; if (from >= 0 && !jump) { const S = new Set(papers), P = new Set(T[from].papers); for (const a of P) for (const b of near(a)) if (S.has(b) && !P.has(b)) bridge.push([a, b]); bridge.sort((x, y) => citedBy[y[1]].length - citedBy[x[1]].length); bridge.length = Math.min(bridge.length, 10) }
    seen[k] = step; last = k; for (const i of [...papers, ...extra]) lit[i] = step;
    return { topic: t, papers, extra, bridge, jump };
  }

  // The field's history: birth time (0..1) of every paper and the citation that leads to it, from an influential older paper close by
  function history() {
    const ys = N.slice(0, np).map(r => r[4]).filter(Boolean), y0 = Math.min(...ys), y1 = Math.max(...ys), span = y1 - y0 + 1, birth = new Float32Array(np), links = [], count = [];
    for (let i = 0; i < np; i++) {
      const y = N[i][4] || y1; let p = -1, s = -1; for (const b of cites[i]) if (N[b][4] && N[b][4] < y) { const v = Math.log1p(citedBy[b].length) / (far(i, b) + .15); if (v > s) { s = v; p = b } }
      birth[i] = (y - y0 + (p < 0 ? random() : Math.min(far(i, p) / 1.2, .98))) / span; if (p >= 0) links.push([p, i]); count[y - y0] = (count[y - y0] || 0) + 1;
    }
    let c = 0; return { birth, links, years: Array.from({ length: span }, (_, k) => ({ year: y0 + k, papers: c += count[k] || 0 })) };
  }

  // Papers one citation away from these, the ones linked to most of them first
  function around(ids, k = 40) {
    const S = new Set(ids), M = new Map(); for (const i of S) for (const b of near(i)) if (!S.has(b)) M.set(b, [...(M.get(b) || []), i]);
    return [...M].map(([b, from]) => [from.length / Math.log(6 + near(b).length), b, from[0]]).sort((x, y) => y[0] - x[0]).slice(0, k).map(([, b, from]) => [from, b]);
  }

  // Papers whose title or topic shares the rare words of a question; common words such as "expansion" count for nothing
  let index = null;
  function match(q, k = 40) {
    if (!index) { index = new Map(); for (let i = 0; i < np; i++) for (const w of new Set(wordsOf(N[i][2]))) (index.get(w) || index.set(w, new Set()).get(w)).add(i); members.forEach((u, j) => { if (!general.has(j + np)) for (const w of wordsOf(N[j + np][2])) for (const i of u) (index.get(w) || index.set(w, new Set()).get(w)).add(i) }) }
    const s = new Map(); for (const w of new Set(wordsOf(q))) { const u = index.get(w); if (!u || u.size > np * .08 || /^(the|and|for|with|what|which|how|are|was|were|does|that|this|from|have|has|can|use|used|using|into|between|paper|about|when|why|not|all|who|their|been|other|most|than|show|make|table|list|study|studie|method)$/.test(w)) continue; for (const i of u) s.set(i, (s.get(i) || 0) + Math.log(np / u.size)) }
    const r = [...s].sort((a, b) => b[1] - a[1] || citedBy[b[0]].length - citedBy[a[0]].length), top = r[0]?.[1] || 0; return r.filter(x => x[1] >= top * .5).slice(0, k).map(x => x[0]);
  }
  // What one question has touched so far, and how brightly each paper shines for it: a paper that several searches return
  // outshines one that came up once, a paper being read or cited outshines both. Nothing here is random.
  function trail() {
    const guess = new Set(), found = new Map(), read = new Set(), cited = new Set(), ok = a => [...new Set(a)].filter(i => i >= 0 && i < np), known = i => found.has(i) || read.has(i) || cited.has(i);
    const add = (kind, ids) => {
      const a = ok(ids), fresh = a.filter(i => kind === 'read' ? !read.has(i) : kind === 'cited' ? !cited.has(i) : !known(i) && !(kind === 'guess' && guess.has(i)));
      if (kind === 'found') a.forEach((i, k) => found.set(i, (found.get(i) || 0) + 1 / (1 + k * .12))); else for (const i of a) ({ guess, read, cited })[kind].add(i);
      return fresh;
    };
    const light = i => cited.has(i) ? 1.7 : read.has(i) ? 1.5 : found.has(i) ? .7 + .5 * Math.min(found.get(i) / 2, 1) : guess.has(i) ? .6 : .32;
    // Topics that these papers belong to far more often than chance would have it
    const themes = (k = 3) => {
      const W = new Map(); for (const i of new Set([...found.keys(), ...read, ...cited])) W.set(i, Math.min(found.get(i) || 0, 2) + (read.has(i) ? 1 : 0) + (cited.has(i) ? 1.5 : 0));
      const all = [...W.values()].reduce((a, b) => a + b, 0); if (!all) return [];
      return T.map(t => { let w = 0, c = 0; for (const i of t.papers) if (W.has(i)) { w += W.get(i); c++ } const s = w / all; return [c < 2 || s < .22 ? 0 : s * Math.log(s * np / t.papers.length), t] }).filter(x => x[0] > .45).sort((a, b) => b[0] - a[0]).slice(0, k).map(x => x[1]);
    };
    return { add, light, themes, known, read, cited, links: ids => { const S = new Set(ids), L = []; for (const a of S) for (const b of near(a)) if (known(b) && (!S.has(b) || a < b)) L.push(cites[a].includes(b) ? [b, a] : [a, b]); return L }, forget: () => cited.clear(), count: () => ({ found: new Set([...found.keys(), ...read, ...cited]).size, read: read.size, cited: cited.size }) };
  }
  const milestones = MILESTONES.map(([name, id]) => ({ name, i: byId.get(id) })).filter(m => m.i != null).map(m => ({ ...m, year: N[m.i][4] })).sort((a, b) => a.year - b.year);
  return { milestones, topics: T, best, next, history, around, match, trail, relation: (a, b) => R[a * n + b] };
}
