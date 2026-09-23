#!/usr/bin/env python
"""
lundo_ingest.py: push lundo/chunks.jsonl into Lundo's index (Vectorize + D1)
through the Worker's POST /api/admin/ingest. The Worker embeds each batch with
Workers AI (bge-m3), so nothing but the admin token is needed here.

    python scripts/lundo_ingest.py                     # full rebuild (reset + upload)
    python scripts/lundo_ingest.py --url http://localhost:5173

ADMIN_TOKEN is read from scripts/.env (gitignored); the same value must be set
on the Worker with `npx wrangler secret put ADMIN_TOKEN`.
"""
from __future__ import annotations

import argparse
import json
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def admin_token() -> str:
    for line in (ROOT / "scripts" / ".env").read_text(encoding="utf-8").splitlines():
        if line.startswith("LUNDO_ADMIN_TOKEN="):
            return line.split("=", 1)[1].strip()
    raise SystemExit("LUNDO_ADMIN_TOKEN missing in scripts/.env")


def post(url: str, token: str, payload: dict) -> dict:
    req = urllib.request.Request(
        f"{url}/api/admin/ingest",
        data=json.dumps(payload).encode(),
        headers={"content-type": "application/json", "authorization": f"Bearer {token}",
                 "user-agent": "lundo-ingest/1.0"},  # Cloudflare blocks the default urllib UA
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="https://mertoshi.mertoshi.workers.dev")
    ap.add_argument("--batch", type=int, default=20)
    args = ap.parse_args()

    token = admin_token()
    chunks = [json.loads(l) for l in (ROOT / "lundo" / "chunks.jsonl").read_text(encoding="utf-8").splitlines() if l]
    print(post(args.url, token, {"chunks": [], "reset": True}))
    for i in range(0, len(chunks), args.batch):
        res = post(args.url, token, {"chunks": chunks[i : i + args.batch]})
        print(f"{min(i + args.batch, len(chunks))}/{len(chunks)}", res)
        time.sleep(0.3)


if __name__ == "__main__":
    main()
