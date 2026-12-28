#!/usr/bin/env python3
"""STUB GOOGLE OAUTH/PICKER V45 — simule Google avec l'erreur EXACTE
renvoyée au utilisateur (ticket 29/12/2025) :

  « Google Photos Picker API has not been used in project 71775542534
    before or it is disabled. Enable it by visiting
    https://console.developers.google.com/apis/api/photospicker.
    googleapis.com/overview?project=71775542534 then retry. … »

Endpoints :
  POST /token           → authorization_code | refresh_token (scope Picker inclus)
  POST /v1/sessions     → selon mode : 403 SERVICE_DISABLED | ressource Session
  GET  /v1/sessions/:id → état IN_PROGRESS
  GET  /control?picker=disabled|normal   (bascule de mode)
  GET  /state                            (lecture du mode courant)

Port 9902 (la V44 utilise 9901 — exécution parallèle possible).
"""
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

STATE = {'picker': 'disabled'}  # par défaut : l'API est « non activée »

SERVICE_DISABLED_403 = {
    "error": {
        "code": 403,
        "message": (
            "Google Photos Picker API has not been used in project "
            "71775542534 before or it is disabled. Enable it by visiting "
            "https://console.developers.google.com/apis/api/photospicker.googleapis.com/overview?project=71775542534 "
            "then retry. If you enabled this API recently, wait a few "
            "minutes for the action to propagate to our systems and retry."
        ),
        "status": "PERMISSION_DENIED",
    }
}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, code, payload):
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        if self.path.startswith('/control'):
            if 'picker' in q:
                STATE['picker'] = q['picker'][0]
            self._json(200, STATE)
        elif self.path.startswith('/state'):
            self._json(200, STATE)
        elif self.path.startswith('/v1/sessions/'):
            self._json(200, {
                'id': 'sess-stub-v45',
                'pickerUri': 'https://photos.google.com/picker/stub',
                'state': 'IN_PROGRESS',
            })
        else:
            self._json(404, {'error': 'not found'})

    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        self.rfile.read(n)
        if self.path.startswith('/token'):
            self._json(200, {
                'access_token': 'at-stub-v45',
                'refresh_token': 'rt-stub-v45',
                'id_token': (
                    # header.payload.signature — payload : {"email": "..."}
                    'eyJhbGciOiJSUzI1NiJ9.'
                    'eyJlbWFpbCI6ImZhbWlsbGVAdGVzdC1tYWVsbGlzLmZyIn0.'
                    'c2ln'
                ),
                'scope': (
                    'https://www.googleapis.com/auth/photospicker.mediaitems.readonly '
                    'openid email'
                ),
            })
        elif self.path.startswith('/v1/sessions'):
            if STATE['picker'] == 'disabled':
                # l'erreur EXACTE du ticket utilisateur (403 SERVICE_DISABLED)
                self._json(403, SERVICE_DISABLED_403)
            else:
                self._json(200, {
                    'id': 'sess-stub-v45',
                    'pickerUri': 'https://photos.google.com/picker/stub',
                    'state': 'IN_PROGRESS',
                })
        else:
            self._json(404, {'error': 'not found'})


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 9902), Handler)
    print('Stub Google V45 prêt sur http://127.0.0.1:9902', flush=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    threading.Event().wait()
