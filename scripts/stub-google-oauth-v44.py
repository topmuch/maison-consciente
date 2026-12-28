"""Stub Google OAuth + Photos Picker API pour les preuves V44.

Simule les endpoints Google réels (surchargeables par env dans le
code V44 : GOOGLE_OAUTH_TOKEN_URL / GOOGLE_PICKER_API_BASE) :
  POST /token            → authorization_code | refresh_token
  POST /picker/v1/sessions → ressource Session | 403 scopes insuffisants

Modes (GET /control?mode=…&picker=… puis GET /state pour lire) :
  mode=stale         → consentement ET refresh SANS le scope Picker
                       (simule « Photos Picker API non activée » :
                       Google n'accorde que openid email)
  mode=refresh_stale → consentement OK, refresh SANS le scope Picker
                       (simule le token obsolète déjà stocké du foyer —
                       l'état exact de l'utilisateur au moment du ticket)
  mode=ok            → consentement ET refresh AVEC le scope Picker
  picker=403         → sessions.create renvoie 403 « Request had
                       insufficient authentication scopes. » (l'erreur
                       exacte remontée par l'utilisateur)
"""
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

PICKER_SCOPE = "https://www.googleapis.com/auth/photospicker.mediaitems.readonly"

state = {"mode": "ok", "picker": "normal"}
lock = threading.Lock()

# id_token JWT-shaped (payload décodé par l'app sans vérif signature)
def make_id_token(email: str) -> str:
    import base64
    b64 = lambda s: base64.urlsafe_b64encode(json.dumps(s).encode()).decode().rstrip("=")
    return f"{b64({'alg': 'RS256', 'kid': 'stub'})}.{b64({'email': email, 'sub': 'stub-user'})}.sig"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):  # silence
        pass

    def _json(self, code: int, payload: dict):
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        if self.path.startswith("/control"):
            with lock:
                if "mode" in q:
                    state["mode"] = q["mode"][0]
                if "picker" in q:
                    state["picker"] = q["picker"][0]
            self._json(200, state)
            return
        if self.path.startswith("/state"):
            self._json(200, state)
            return
        self._json(404, {"error": "not found"})

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = parse_qs(self.rfile.read(length).decode())
        with lock:
            mode, picker = state["mode"], state["picker"]

        if self.path.startswith("/token"):
            grant = body.get("grant_type", [""])[0]
            if grant == "authorization_code":
                # consentement : scope selon le mode
                scope = (
                    "openid email"
                    if mode in ("stale", "refresh_stale")
                    else f"{PICKER_SCOPE} openid email"
                )
                self._json(200, {
                    "access_token": f"at-{mode}-consent",
                    "refresh_token": f"rt-{mode}-consent",
                    "id_token": make_id_token("famille@test-maellis.fr"),
                    "scope": scope,
                    "token_type": "Bearer",
                })
                return
            if grant == "refresh_token":
                # refresh : le scope du consentement D'ORIGINE
                scope = (
                    "openid email"
                    if mode in ("stale", "refresh_stale")
                    else f"{PICKER_SCOPE} openid email"
                )
                self._json(200, {
                    "access_token": f"at-{mode}-refresh",
                    "scope": scope,
                    "token_type": "Bearer",
                })
                return
            self._json(400, {"error": "unsupported_grant_type"})
            return

        if self.path.startswith("/picker/v1/sessions"):
            if picker == "403":
                self._json(403, {
                    "error": {"code": 403,
                              "message": "Request had insufficient authentication scopes.",
                              "status": "PERMISSION_DENIED"}})
                return
            self._json(200, {
                "id": "sess-stub-1234",
                "pickerUri": "https://photos.google.com/picker?stub=1",
                "state": "IN_PROGRESS",
            })
            return

        self._json(404, {"error": "not found"})


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 9901), Handler)
    print("Stub Google OAuth prêt sur :9901", flush=True)
    server.serve_forever()
