#!/usr/bin/env python
"""
lundo_eval.py: run lundo/eval.jsonl through the live Lundo pipeline and score it.

Per question (admin requests return a `debug` block: retrieved docs, web flag, language):
  kb_hit      a gold document is among the retrieved chunks (only for questions
              whose answer lives outside the always-pinned profile/post list)
  checks      all `must` keyword groups present, no `must_not` pattern matched
  lang        the answer is written in the question's language
  routing     web search ran exactly when the item says it should (`web` field)
  judge       an LLM judge (different model from the answerer) compares the answer
              with the reference: correct / hallucinated

    python scripts/lundo_eval.py --label baseline
    python scripts/lundo_eval.py --label router --only bio,unanswerable

Results go to lundo/eval_results/<label>.json; a summary table is printed.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(Path(__file__).resolve().parent))
from lundo_ingest import admin_token  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://mertoshi.mertoshi.workers.dev"
JUDGE_MODELS = ["deepseek/deepseek-v4.1-flash:nitro", "google/gemini-3.8-flash"]
PINNED = {"profile", "posts"}


def post(path: str, payload: dict, token: str, timeout: int = 180) -> dict:
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload).encode(),
        headers={"content-type": "application/json", "authorization": f"Bearer {token}",
                 "user-agent": "lundo-eval/1.0"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def answer_lang(text: str) -> str:
    t = text.lower()
    words = re.findall(r"[^\W\d_]+", t)
    tr = sum(w in {"ve", "bir", "bu", "için", "ile", "olarak", "da", "de", "değil", "olan", "mert'in"} for w in words)
    de = sum(w in {"und", "der", "die", "das", "ist", "nicht", "mit", "von", "für", "ein", "eine", "hat"} for w in words)
    en = sum(w in {"the", "and", "is", "of", "to", "in", "his", "was", "with", "not", "for"} for w in words)
    if re.search(r"[ğşı]", t):
        tr += 3
    best = max((tr, "tr"), (de, "de"), (en, "en"))
    return best[1]


JUDGE_PROMPT = """You grade answers of a website assistant about a person (Mert Koca).

PROFILE (all of this is true and may be used freely in any answer):
{profile}

Question: {q}
Reference answer (ground truth written by the site owner): {ref}
Assistant answer: {a}

Return ONLY a JSON object: {{"correct": true|false, "hallucination": true|false, "note": "<12 words"}}
- correct: the answer gives the key facts of the reference (or, when the reference says the information is unknown, clearly says it is not known) and does not contradict it. Extra detail that matches the PROFILE is fine.
- hallucination: true ONLY if the answer (a) contradicts the reference or the PROFILE, or (b) states a personal fact about Mert (birthplace, age, jobs, results he obtained, publications, affiliations, numbers about his own work) that appears in neither the PROFILE nor the reference. Explanations of methods, literature or web news come from documents you cannot see: do NOT count them as hallucination unless they contradict the reference. Contact details from the PROFILE are fine."""


def judge(item: dict, answer: str, token: str) -> dict:
    profile = (ROOT / "lundo" / "profile.md").read_text(encoding="utf-8")
    msg = JUDGE_PROMPT.format(profile=profile, q=item["q"], ref=item["ref"], a=answer[:3000])
    try:
        text = post("/api/admin/complete", {"models": JUDGE_MODELS, "max_tokens": 150,
                                            "messages": [{"role": "user", "content": msg}]}, token)["text"]
        m = re.search(r"\{.*\}", text, re.S)
        return json.loads(m.group(0)) if m else {"error": text[:100]}
    except Exception as e:  # noqa: BLE001
        return {"error": str(e)[:100]}


def run_item(item: dict, token: str) -> dict:
    t = time.time()
    try:
        res = post("/api/chat", {"message": item["q"], "conversation_history": item.get("history", [])}, token)
    except Exception as e:  # noqa: BLE001
        return {"id": item["id"], "cat": item["cat"], "error": str(e), "secs": time.time() - t}
    out = {"id": item["id"], "cat": item["cat"], "lang": item["lang"], "secs": round(time.time() - t, 1),
           "answer": res.get("answer", ""), "debug": res.get("debug", {})}
    score(item, out)
    out["judge"] = judge(item, out["answer"], token)
    return out


def score(item: dict, out: dict) -> None:
    """Deterministic metrics, recomputable from a saved answer + debug block."""
    a, dbg = out.get("answer", ""), out.get("debug", {})
    docs = dbg.get("docs", [])
    gold = [g for g in item.get("gold", []) if g not in PINNED]
    for k in ("kb_hit", "kb_hit3", "routing_ok"):
        out.pop(k, None)
    if gold:
        out["kb_hit"] = any(d.startswith(g) for d in docs for g in gold)
        out["kb_hit3"] = any(d.startswith(g) for d in docs[:3] for g in gold)
    low = a.lower()
    must_ok = all(any(alt.lower() in low for alt in grp) for grp in item.get("must", []))
    not_ok = not any(re.search(p, a, re.I) for p in item.get("must_not", []))
    out["checks"] = must_ok and not_ok
    out["lang_ok"] = answer_lang(a) == item["lang"]
    if "web" in item:
        out["routing_ok"] = bool(dbg.get("web")) == item["web"]


def rate(rows: list[dict], key: str, sub: str | None = None) -> str:
    vals = [(r[key][sub] if sub else r[key]) for r in rows if key in r and (not sub or sub in r[key])]
    vals = [v for v in vals if isinstance(v, bool)]
    return f"{sum(vals)}/{len(vals)}" if vals else "-"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--label", required=True)
    ap.add_argument("--only", help="comma-separated categories")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--rejudge", action="store_true", help="re-score saved answers of --label, no new questions")
    args = ap.parse_args()

    token = admin_token()
    items = [json.loads(l) for l in (ROOT / "lundo" / "eval.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    if args.only:
        cats = set(args.only.split(","))
        items = [i for i in items if i["cat"] in cats]
    outdir = ROOT / "lundo" / "eval_results"
    if args.rejudge:
        saved = {r["id"]: r for r in json.loads((outdir / f"{args.label}.json").read_text(encoding="utf-8"))}
        by_id = {i["id"]: i for i in items}
        rows = [saved[i] for i in by_id if i in saved]
        with ThreadPoolExecutor(args.workers) as ex:
            judged = list(ex.map(lambda r: judge(by_id[r["id"]], r.get("answer", ""), token), rows))
        for r, j in zip(rows, judged):
            r["judge"] = j
            score(by_id[r["id"]], r)
    else:
        with ThreadPoolExecutor(args.workers) as ex:
            rows = list(ex.map(lambda it: run_item(it, token), items))

    outdir.mkdir(exist_ok=True)
    (outdir / f"{args.label}.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")

    by = defaultdict(list)
    for r in rows:
        by[r["cat"]].append(r)
    print(f"\n{args.label}: {len(rows)} questions")
    print(f"{'category':14} {'n':>3} {'kb_hit':>7} {'hit@3':>7} {'checks':>7} {'lang':>7} {'route':>7} {'correct':>8} {'halluc':>7} {'sec':>5}")
    for cat, rs in [*sorted(by.items()), ("ALL", rows)]:
        ok = [r for r in rs if "error" not in r]
        secs = sum(r["secs"] for r in ok) / max(1, len(ok))
        print(f"{cat:14} {len(rs):>3} {rate(ok, 'kb_hit'):>7} {rate(ok, 'kb_hit3'):>7} {rate(ok, 'checks'):>7} {rate(ok, 'lang_ok'):>7} "
              f"{rate(ok, 'routing_ok'):>7} {rate(ok, 'judge', 'correct'):>8} {rate(ok, 'judge', 'hallucination'):>7} {secs:>5.1f}")
    errs = [r["id"] for r in rows if "error" in r]
    if errs:
        print("errors:", errs)
    bad = [r["id"] for r in rows if "error" not in r and (not r.get("checks") or r.get("judge", {}).get("hallucination")
                                                          or r.get("judge", {}).get("correct") is False)]
    print("to look at:", bad)


if __name__ == "__main__":
    main()
