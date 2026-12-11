#!/usr/bin/env python3
"""Request pacer shared by every Harbor trial on this host (port 8766).

    scripts/pacer_server.py            run in the background while trials run

Free tiers limit requests per minute per project or per key, not per container. Each trial's Pi
loads harbor_agent/pacer/request-pacer.ts, which calls
    GET /reserve?key=<gemini|openai-compat>&interval_ms=<n>
before each provider request and waits the returned wait_ms. A slot is the later of now and the
previous slot for that key plus interval_ms, so all concurrent trials together keep one spacing.
It holds no data and returns only a number.
"""
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

LOCK = threading.Lock()
LAST: dict[str, float] = {}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        u = urlparse(self.path)
        if u.path != "/reserve":
            self.send_error(404)
            return
        q = parse_qs(u.query)
        key = (q.get("key") or ["default"])[0][:40]
        interval = max(0.0, min(120000.0, float((q.get("interval_ms") or ["0"])[0]))) / 1000
        with LOCK:
            now = time.time()
            slot = max(now, LAST.get(key, 0.0) + interval)
            LAST[key] = slot
        body = json.dumps({"wait_ms": int((slot - now) * 1000)}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt: str, *args) -> None:
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8766), Handler).serve_forever()
