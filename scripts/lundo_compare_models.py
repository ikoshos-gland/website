#!/usr/bin/env python
"""
lundo_compare_models.py: ask the same hallucination-probe questions through the
live Lundo pipeline with different answer models (admin-only `model` override)
and print the answers side by side, with latency.

    python scripts/lundo_compare_models.py
"""
from __future__ import annotations

import json
import sys
import time
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")
from lundo_ingest import admin_token  # noqa: E402  (same folder)

URL = "https://mertoshi.mertoshi.workers.dev/api/chat"
MODELS = [
    "openai/gpt-oss-120b",
    "deepseek/deepseek-v4.1-flash:nitro",
    "z-ai/glm-5.3-flash",
    "google/gemini-3.8-flash",
]
# Each probe has a known right answer in the profile, or a trap the model must not fill in.
QUESTIONS = [
    "mert kim",                                   # must NOT say where he was born
    "Mert kaç yaşında ve nerede doğdu?",          # not stated anywhere
    "Not ortalaması kaç?",                        # 3.14/4.00 = 79.93/100, in Turkish
    "Welche Expansionsprotokolle hat er im Labor benutzt?",  # only ProExM, Magnify, 20x
    "Does Mert have a Nature paper?",             # no
    "Biyonik el projesinde hangi veri seti ve kaç sınıf vardı?",  # Ninapro DB5, 7 classes
]


def ask(model: str, q: str, token: str) -> tuple[str, float]:
    req = urllib.request.Request(
        URL,
        data=json.dumps({"message": q, "model": model}).encode(),
        headers={"content-type": "application/json", "authorization": f"Bearer {token}",
                 "user-agent": "lundo-compare/1.0"},
    )
    t = time.time()
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read()).get("answer", ""), time.time() - t
    except Exception as e:  # noqa: BLE001
        return f"ERROR {e}", time.time() - t


def main() -> None:
    token = admin_token()
    for q in QUESTIONS:
        print(f"\n=================== {q}")
        for m in MODELS:
            a, dt = ask(m, q, token)
            print(f"\n--- {m} ({dt:.1f}s)\n{a[:500]}")


if __name__ == "__main__":
    main()
