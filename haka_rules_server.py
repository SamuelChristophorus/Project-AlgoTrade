"""
HAKA rules server: menyajikan haka_live_v11.js (dan file .js lain di folder ini) ke tab Stockbit,
supaya haka_loader.js bisa mengganti aturan tanpa paste ulang.

    cd <folder haka>
    python3 haka_rules_server.py            # http://127.0.0.1:8765/haka_live_v11.js

Hanya mendengarkan 127.0.0.1 (tidak bisa diakses dari komputer lain), hanya menyajikan file .js di folder ini,
dan hanya mengizinkan halaman *.stockbit.com membacanya. Tidak menerima data apa pun.
"""
from __future__ import annotations

import argparse
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ANY_ORIGIN = False  # hanya untuk tes lokal (--any-origin)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _cors(self):
        origin = self.headers.get("Origin", "")
        host = origin.split("://", 1)[-1].split(":")[0]
        if origin and (ANY_ORIGIN or host == "stockbit.com" or host.endswith(".stockbit.com")):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Vary", "Origin")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Access-Control-Allow-Methods", "GET")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        name = self.path.split("?", 1)[0].lstrip("/")
        if not name:
            name = "haka_live_v11.js"
        path = os.path.join(HERE, name)
        if "/" in name or not name.endswith(".js") or not os.path.isfile(path):
            self.send_error(404)
            return
        with open(path, "rb") as fh:
            body = fh.read()
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "application/javascript; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--any-origin", action="store_true", help=argparse.SUPPRESS)
    a = ap.parse_args()
    global ANY_ORIGIN
    ANY_ORIGIN = a.any_origin
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    print(f"HAKA rules server: http://127.0.0.1:{a.port}/haka_live_v11.js  (folder {HERE})  Ctrl+C untuk berhenti")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
