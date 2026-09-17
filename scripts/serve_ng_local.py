#!/usr/bin/env python
"""
serve_ng_local.py: local stand-in for the Azure Blob container, so the
Neuroglancer page can be tested end to end before anything is uploaded.

Serves the two trees written by `build_ng_precomputed.py pack`:
    upload/gz/...     gzipped chunks with the .gz suffix already stripped,
                      sent with "Content-Encoding: gzip"
    upload/plain/...  everything else (info files, jpeg chunks, draco meshes)
and answers every request with "Access-Control-Allow-Origin: *", the same thing
the storage account's CORS rule does in production.

Usage:
    python scripts/serve_ng_local.py            # http://localhost:9000
    then set VITE_NG_DATA_URL=http://localhost:9000 in .env.local
"""
from __future__ import annotations
import argparse
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

UPLOAD_DEFAULT = r"C:\Users\pc\Claude\lsd_view\web\upload"


class Handler(BaseHTTPRequestHandler):
    root = UPLOAD_DEFAULT
    protocol_version = "HTTP/1.1"

    def _find(self):
        rel = unquote(urlparse(self.path).path).lstrip("/")
        if ".." in rel.split("/"):
            return None, False
        for sub, gz in (("gz", True), ("plain", False)):
            p = os.path.join(self.root, sub, *rel.split("/"))
            if os.path.isfile(p):
                return p, gz
        return None, False

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Expose-Headers", "Content-Length, Content-Range, Content-Encoding")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_HEAD(self):
        self.do_GET(body=False)

    def do_GET(self, body=True):
        path, gz = self._find()
        if path is None:
            self.send_response(404)
            self._cors()
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        with open(path, "rb") as fh:
            data = fh.read()
        # Neuroglancer reads multilod mesh fragments with a Range request
        status, rng = 200, self.headers.get("Range")
        total = len(data)
        if rng and rng.startswith("bytes=") and not gz:
            a, _, b = rng[6:].partition("-")
            start = int(a) if a else max(total - int(b), 0)
            end = min(int(b), total - 1) if (a and b) else total - 1
            data, status = data[start:end + 1], 206
        self.send_response(status)
        self._cors()
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{total}")
        if gz:
            self.send_header("Content-Encoding", "gzip")
        is_json = os.path.basename(path) == "info"
        self.send_header("Content-Type", "application/json" if is_json else "application/octet-stream")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if body:
            self.wfile.write(data)

    def log_message(self, fmt, *args):
        if self.server.verbose:
            super().log_message(fmt, *args)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--root", default=UPLOAD_DEFAULT)
    ap.add_argument("--port", type=int, default=9000)
    ap.add_argument("--verbose", action="store_true", help="log every request")
    a = ap.parse_args()
    Handler.root = a.root
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    srv.verbose = a.verbose
    print(f"serving {a.root} at http://localhost:{a.port}  (Ctrl+C to stop)", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("stopped")


if __name__ == "__main__":
    main()
