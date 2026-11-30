#!/usr/bin/env python3
"""Local server for the Redstone viewer. Standard library only.

  python3 local-viewer/server.py

Serves the viewer and relays "refresh" requests to the browser extension, which posts fresh data back.
Binds to 127.0.0.1 only. Every API call needs a secret token (generated once into local-viewer/.token),
and the Host header is checked, so other websites cannot read your data or trigger updates.
"""
import json, os, secrets, time, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("REDSTONE_PORT", "8765"))
TOKEN_FILE = os.path.join(HERE, ".token")
DATA_FILE = os.path.join(HERE, "redstone-data.json")
MAX_BODY = 20 * 1024 * 1024
ALLOWED_HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}


def private_write(path, text):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(text)


if os.path.exists(TOKEN_FILE):
    TOKEN = open(TOKEN_FILE, encoding="utf-8").read().strip()
else:
    TOKEN = secrets.token_urlsafe(24)
    private_write(TOKEN_FILE, TOKEN)

lock = threading.Lock()
state = {"data": None, "updatedAt": 0, "refresh": False, "message": "", "kind": "idle", "extensionSeenAt": 0}
if os.path.exists(DATA_FILE):
    try:
        state["data"] = json.load(open(DATA_FILE, encoding="utf-8"))
        state["updatedAt"] = int(os.path.getmtime(DATA_FILE) * 1000)
    except Exception:
        pass


class Handler(BaseHTTPRequestHandler):
    server_version = "RedstoneLocal"

    def log_message(self, *a):  # keep the console quiet
        pass

    def _send(self, code, body, ctype="application/json"):
        raw = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(raw)

    def _guard(self, need_token=True):
        if self.headers.get("Host", "") not in ALLOWED_HOSTS:
            self._send(403, {"error": "bad host"}); return False
        if need_token and not secrets.compare_digest(self.headers.get("X-Token", ""), TOKEN):
            self._send(401, {"error": "bad token"}); return False
        return True

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY or "application/json" not in self.headers.get("Content-Type", ""):
            self._send(400, {"error": "bad request"}); return None
        try:
            return json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            self._send(400, {"error": "bad json"}); return None

    def do_GET(self):
        path, _, query = self.path.partition("?")
        if path == "/":
            if not self._guard(need_token=False): return
            html = open(os.path.join(HERE, "viewer.html"), "rb").read()
            return self._send(200, html, "text/html; charset=utf-8")
        if not self._guard(): return
        if path == "/api/poll":  # called by the extension
            with lock:
                state["extensionSeenAt"] = int(time.time() * 1000)
                return self._send(200, {"refresh": state["refresh"]})
        if path == "/api/state":  # called by the viewer
            have = int(dict(p.split("=") for p in query.split("&") if "=" in p).get("have", 0) or 0)
            with lock:
                out = {k: state[k] for k in ("updatedAt", "refresh", "message", "kind", "extensionSeenAt")}
                out["now"] = int(time.time() * 1000)
                if state["updatedAt"] != have:
                    out["data"] = state["data"]
                return self._send(200, out)
        self._send(404, {"error": "not found"})

    def do_POST(self):
        if not self._guard(): return
        path = self.path.partition("?")[0]
        body = self._body()
        if body is None: return
        with lock:
            if path == "/api/refresh":
                state.update(refresh=True, kind="requested", message="Waiting for the browser extension…")
            elif path == "/api/data":
                if not isinstance(body.get("accounts"), list):
                    return self._send(400, {"error": "bad data"})
                private_write(DATA_FILE, json.dumps(body))
                state.update(data=body, updatedAt=int(time.time() * 1000), refresh=False, kind="ok", message="")
            elif path == "/api/error":
                state.update(refresh=False, kind="error", message=str(body.get("message", "Unknown error"))[:300])
            else:
                return self._send(404, {"error": "not found"})
        self._send(200, {"ok": True})


if __name__ == "__main__":
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Redstone local server running.\n  Open:  http://127.0.0.1:{PORT}/#t={TOKEN}\n  Extension token (paste once into the extension popup): {TOKEN}\nCtrl+C to stop.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
