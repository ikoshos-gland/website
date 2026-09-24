#!/usr/bin/env python
"""
lundo_build_corpus.py: build Lundo's knowledge base as lundo/chunks.jsonl.

Sources
  profile   lundo/profile.md                    pinned: always in the prompt
  pubs      lundo/publications.md               publication details + abstracts
  blog      content/blog/*.mdx                   only versions that are live
                                                 (not draft, not comingSoon)
  thesis    the bachelor thesis PDF (German)     --thesis path
  chapter   the Springer book chapter PDF        --chapter path

Each chunk is ~1200 characters, split on headings/paragraphs, and carries its
document title and section so retrieval sees context ("contextual chunks").

Usage:
    python scripts/lundo_build_corpus.py --thesis C:/Users/pc/Downloads/Mert_Koca_Thesispdf.pdf
        --chapter C:/Users/pc/Downloads/978-3-032-03370-3_21.pdf
    python scripts/lundo_ingest.py            # push to the Worker
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAX_CHARS = 1200


def split_text(text: str, max_chars: int = MAX_CHARS) -> list[str]:
    """Greedy paragraph packing; long paragraphs fall back to sentence splits."""
    paras = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    pieces: list[str] = []
    for p in paras:
        if len(p) <= max_chars:
            pieces.append(p)
            continue
        buf = ""
        for s in re.split(r"(?<=[.!?])\s+", p):
            if buf and len(buf) + len(s) > max_chars:
                pieces.append(buf.strip())
                buf = ""
            buf += s + " "
        if buf.strip():
            pieces.append(buf.strip())
    chunks, buf = [], ""
    for p in pieces:
        if buf and len(buf) + len(p) > max_chars:
            chunks.append(buf.strip())
            buf = ""
        buf += p + "\n\n"
    if buf.strip():
        chunks.append(buf.strip())
    return chunks


def sections(markdown: str) -> list[tuple[str, str]]:
    """Split markdown on #..### headings -> [(heading, body)]."""
    out, head, buf = [], "", []
    for line in markdown.splitlines():
        m = re.match(r"^#{1,3}\s+(.*)", line)
        if m:
            if "\n".join(buf).strip():
                out.append((head, "\n".join(buf)))
            head, buf = m.group(1).strip(), []
        else:
            buf.append(line)
    if "\n".join(buf).strip():
        out.append((head, "\n".join(buf)))
    return out


def make(doc: str, title: str, section: str, url: str, lang: str, text: str, n: int) -> dict:
    key = hashlib.sha1(f"{doc}|{section}|{n}".encode()).hexdigest()[:12]
    return {"id": f"{doc[:40]}-{key}", "doc": doc, "title": title, "section": section,
            "url": url, "lang": lang, "text": text}


def from_markdown(doc: str, title: str, url: str, lang: str, md: str) -> list[dict]:
    chunks = []
    for head, body in sections(md):
        for piece in split_text(body):
            chunks.append(make(doc, title, head, url, lang, piece, len(chunks)))
    return chunks


# ---------------------------------------------------------------- blog

def frontmatter(raw: str) -> tuple[dict, str]:
    m = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n", raw, re.S)
    if not m:
        return {}, raw
    meta = {}
    for line in m.group(1).splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip()] = v.strip().strip("\"'")
    return meta, raw[m.end():]


def mdx_to_text(body: str) -> str:
    body = re.sub(r"^\s*(import|export)\s.*$", "", body, flags=re.M)
    body = re.sub(r"\{/\*.*?\*/\}", "", body, flags=re.S)             # MDX comments
    body = re.sub(r"<([A-Z]\w*)[^>]*?/>", "", body, flags=re.S)        # <Widget ... />
    body = re.sub(r"</?[A-Za-z][^>]*>", "", body)                      # remaining tags, keep text
    body = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", body)                   # images
    body = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", body)               # links -> text
    body = re.sub(r"\[@[^\]]+\]", "", body)                            # citation keys
    return re.sub(r"\n{3,}", "\n\n", body)


def blog_index() -> list[dict]:
    """One pinned chunk listing every live post with its date, newest first, so
    "what is his latest post?" works (retrieval can't sort by date)."""
    posts: dict[str, dict] = {}
    for path in sorted((ROOT / "content" / "blog").glob("*.mdx")):
        meta, _ = frontmatter(path.read_text(encoding="utf-8"))
        if meta.get("draft") == "true" or meta.get("comingSoon") == "true":
            continue
        name = re.sub(r"\.(en|tr|de)$", "", path.stem)
        slug = re.sub(r"^\d+[-_]", "", name).lower()
        p = posts.setdefault(slug, {"date": meta.get("date", ""), "titles": [], "excerpt": ""})
        p["titles"].append(meta.get("title", slug))
        p["excerpt"] = p["excerpt"] or meta.get("excerpt", "")
    lines = [f"- {p['date']}: {' / '.join(p['titles'])} (/blog/{slug}). {p['excerpt']}".strip()
             for slug, p in sorted(posts.items(), key=lambda kv: kv[1]["date"], reverse=True)]
    text = "Published blog posts on mertoshi.online, newest first:\n" + "\n".join(lines)
    return [make("posts", "Blog post list", "", "/blog", "en", text, 0)]


def blog_chunks() -> list[dict]:
    out = []
    for path in sorted((ROOT / "content" / "blog").glob("*.mdx")):
        meta, body = frontmatter(path.read_text(encoding="utf-8"))
        if meta.get("draft") == "true" or meta.get("comingSoon") == "true":
            continue
        name = path.stem
        lang = "en"
        m = re.search(r"\.(en|tr|de)$", name)
        if m:
            lang, name = m.group(1), name[: -3]
        slug = re.sub(r"^\d+[-_]", "", name).lower()
        title = meta.get("title", slug)
        text = f"{meta.get('excerpt', '')}\n\n{mdx_to_text(body)}"
        out += from_markdown(f"blog:{slug}:{lang}", f"Blog: {title}", f"/blog/{slug}", lang, text)
    return out


# ---------------------------------------------------------------- thesis

HEADING = re.compile(r"^(\d{1,2}(?:\.\d{1,2}){0,3})\.\s+([A-ZÄÖÜ].{2,90})$")
THESIS_TITLE = ("Bachelor thesis: Lichtmikroskopische Konnektomik jenseits der Beugungsgrenze"
                " (light-microscopic connectomics beyond the diffraction limit)")


def page_lines(page) -> list[str]:
    out = []
    for line in page.get_text().splitlines():
        s = line.strip()
        if s and not re.fullmatch(r"\d{1,3}|[ivxlc]{1,6}", s):   # page numbers
            out.append(s)
    return out


def reflow(lines: list[str]) -> str:
    """PDF lines -> markdown paragraphs; numbered headings ("2.4. Gelation") -> ##."""
    # A bare number line ("2.8.2.1.") belongs to the heading text on the next line.
    joined: list[str] = []
    for s in lines:
        if joined and re.fullmatch(r"\d{1,2}(?:\.\d{1,2}){0,3}\.", joined[-1]):
            joined[-1] = f"{joined[-1]} {s}"
        else:
            joined.append(s)
    md, para = [], []
    for s in joined:
        h = HEADING.match(s)
        if h:
            if para:
                md.append(" ".join(para))
                para = []
            md.append(f"## {h.group(1)} {h.group(2).title() if h.group(2).isupper() else h.group(2)}")
            continue
        para.append(s)
        if s.endswith((".", ":", "?", "!")) and len(s) < 60:   # short last line ends a paragraph
            md.append(" ".join(para))
            para = []
    if para:
        md.append(" ".join(para))
    return "\n\n".join(md)


def thesis_chunks(pdf: Path) -> list[dict]:
    import fitz  # PyMuPDF

    pages = [page_lines(p) for p in fitz.open(pdf)]
    first = lambda i: pages[i][0].upper() if pages[i] else ""

    def find(prefix: str, start: int = 0) -> int:
        return next(i for i in range(start, len(pages)) if first(i).startswith(prefix))

    chunks: list[dict] = []
    # Abstracts in three languages: from each heading to the next front-matter page.
    marks = {"KURZFASSUNG": "de", "ABSTRACT": "en", "ÖZET": "tr"}
    heads = sorted((find(k), k) for k in marks)
    toc = find("INHALTSVERZEICHNIS")
    for n, (i, k) in enumerate(heads):
        end = heads[n + 1][0] if n + 1 < len(heads) else toc
        body = reflow([l for pg in pages[i:end] for l in pg][1:])
        chunks += from_markdown(f"thesis-abstract-{marks[k]}", THESIS_TITLE, "/thesis", marks[k],
                                f"## Abstract ({k.title()})\n\n{body}")

    # Foreword (Vorwort): Mert's own motivation, one page.
    i = find("VORWORT")
    chunks += from_markdown("thesis-foreword", THESIS_TITLE, "/thesis", "de",
                            "## Vorwort (foreword)\n\n" + reflow(pages[i][1:]))

    # Main text: "1. EINLEITUNG" (after the TOC) up to the list of figures.
    start = find("1. EINLEITUNG", toc + 1)
    stop = next(i for i in range(start, len(pages)) if "ABBILDUNGSVERZEICHNIS" in first(i))
    body = reflow([l for pg in pages[start:stop] for l in pg])
    chunks += from_markdown("thesis", THESIS_TITLE, "/thesis", "de", body)
    return chunks


# ---------------------------------------------------------------- book chapter

def chapter_chunks(pdf: Path) -> list[dict]:
    """Springer chapter PDF: split on the PDF outline's section titles, stop at References."""
    import fitz  # PyMuPDF

    doc = fitz.open(pdf)
    titles = {t for level, t, _ in doc.get_toc() if level == 2}
    blocks: list[str] = []      # "## Title" or a run of body lines
    para: list[str] = []
    started = done = False
    for page in doc:
        for s in page.get_text().replace("\xad\n", "").splitlines():
            s = re.sub(r"[\x00-\x1f]", "", s).strip()   # headings carry a \x07 marker
            if s.startswith("Abstract"):
                started = True
            if not started or not s or re.fullmatch(r"\d{3}", s):   # header, page numbers
                continue
            if s == "References":
                done = True
                break
            if s in titles:
                if para:
                    blocks.append(" ".join(para))
                    para = []
                blocks.append(f"## {s}")
            else:
                para.append(s)
        if done:
            break
    if para:
        blocks.append(" ".join(para))
    title = "Book chapter (2025): Molecular Crowding by Computational Approaches (Coskuner-Weber, Koca, Uversky)"
    return from_markdown("chapter-crowding", title, "https://doi.org/10.1007/978-3-032-03370-3_21", "en",
                         "\n\n".join(blocks))


# ---------------------------------------------------------------- contextual retrieval

CONTEXT_PROMPT = """Document: {title}
Section: {section}

Previous passage (for orientation only): {prev}

PASSAGE:
{text}

Next passage (for orientation only): {next}

Write, in English, 1-2 sentences that situate the PASSAGE within the document: what it covers and which part of the document it is. Then a line starting with "Keywords:" listing 6-10 key terms from the passage, each given in English, German and Turkish where they differ. Use only what the passage says. Output nothing else."""


def contextualize(chunks: list[dict], workers: int = 6) -> None:
    """Anthropic-style contextual retrieval: an LLM-written English context per chunk,
    stored in `context` and used only for retrieval (embedding, BM25, rerank), never
    shown to the answering model. Cached in lundo/context_cache.json by content hash,
    so a rebuild only calls the model for new or changed chunks."""
    from concurrent.futures import ThreadPoolExecutor

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from lundo_eval import post  # admin /api/admin/complete; the OpenRouter key stays in the Worker
    from lundo_ingest import admin_token

    cache_path = ROOT / "lundo" / "context_cache.json"
    cache = json.loads(cache_path.read_text(encoding="utf-8")) if cache_path.exists() else {}
    token = admin_token()

    def key(c: dict) -> str:
        return hashlib.sha1(f"{c['doc']}|{c['section']}|{c['text']}".encode()).hexdigest()

    def job(i: int) -> tuple[str, str]:
        c = chunks[i]
        prev = chunks[i - 1]["text"][-600:] if i and chunks[i - 1]["doc"] == c["doc"] else "(start)"
        nxt = chunks[i + 1]["text"][:300] if i + 1 < len(chunks) and chunks[i + 1]["doc"] == c["doc"] else "(end)"
        msg = CONTEXT_PROMPT.format(title=c["title"], section=c["section"] or "-", prev=prev, text=c["text"], next=nxt)
        for attempt in range(3):
            try:
                text = post("/api/admin/complete", {"models": ["openai/gpt-oss-120b", "deepseek/deepseek-v4.1-flash:nitro"],
                                                    "max_tokens": 220, "messages": [{"role": "user", "content": msg}]},
                            token, timeout=120)["text"].strip()
                return key(c), text
            except Exception as e:  # noqa: BLE001
                err = e
                time.sleep(2 * (attempt + 1))
        print("context failed:", c["id"], err)
        return key(c), ""

    todo = [i for i, c in enumerate(chunks) if c["doc"] not in ("profile", "posts") and key(c) not in cache]
    print(f"contextualizing {len(todo)} new chunks ({len(chunks) - len(todo)} cached or pinned)")
    with ThreadPoolExecutor(workers) as ex:
        for n, (k, text) in enumerate(ex.map(job, todo), 1):
            if text:
                cache[k] = text
            if n % 25 == 0:
                print(f"  {n}/{len(todo)}")
                cache_path.write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding="utf-8")
    cache_path.write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding="utf-8")
    for c in chunks:
        c["context"] = cache.get(key(c), "")


# ---------------------------------------------------------------- main

def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--thesis", type=Path, help="thesis PDF (optional)")
    ap.add_argument("--chapter", type=Path, help="Springer book chapter PDF (optional)")
    ap.add_argument("--contextualize", action="store_true",
                    help="add an LLM-written retrieval context to every chunk (cached)")
    ap.add_argument("--out", type=Path, default=ROOT / "lundo" / "chunks.jsonl")
    args = ap.parse_args()

    chunks = []
    chunks += from_markdown("profile", "About Mert Koca", "/cv", "en",
                            (ROOT / "lundo" / "profile.md").read_text(encoding="utf-8"))
    chunks += from_markdown("pubs", "Publications", "", "en",
                            (ROOT / "lundo" / "publications.md").read_text(encoding="utf-8"))
    chunks += blog_index()
    chunks += blog_chunks()
    if args.thesis:
        chunks += thesis_chunks(args.thesis)
    if args.chapter:
        chunks += chapter_chunks(args.chapter)

    ids = [c["id"] for c in chunks]
    assert len(ids) == len(set(ids)), "duplicate chunk ids"
    if args.contextualize:
        contextualize(chunks)
    args.out.write_text("\n".join(json.dumps(c, ensure_ascii=False) for c in chunks) + "\n", encoding="utf-8")

    by_doc: dict[str, int] = {}
    for c in chunks:
        by_doc[c["doc"]] = by_doc.get(c["doc"], 0) + 1
    for d, n in by_doc.items():
        print(f"{n:4d}  {d}")
    print(f"{len(chunks)} chunks -> {args.out}")


if __name__ == "__main__":
    main()
