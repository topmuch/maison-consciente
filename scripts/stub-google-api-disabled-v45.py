#!/usr/bin/env python3
"""STUB GOOGLE OAUTH/PICKER V45/V46 — simule Google avec l'erreur EXACTE
renvoyée au utilisateur (ticket 29/12/2025) :

  « Google Photos Picker API has not been used in project 71775542534
    before or it is disabled. Enable it by visiting
    https://console.developers.google.com/apis/api/photospicker.
    googleapis.com/overview?project=71775542534 then retry. … »

Endpoints :
  POST /token           → authorization_code | refresh_token (scope Picker inclus)
  POST /v1/sessions     → selon mode : 403 SERVICE_DISABLED | ressource Session
  GET  /v1/sessions/:id → état IN_PROGRESS
  GET  /v1/mediaItems   → liste PickedMediaItem (baseUrl = CDN stub)
  GET  /download/…      → CDN de bytes — applique STRICTEMENT les règles
                          de la doc Picker API (v46) : header Authorization
                          `Bearer <token>` EXIGÉ + paramètre `=d` OU
                          `=w…-h…` EXIGÉ (« =w1600 » seul → 403, exactement
                          comme Google) — reproduit le bug du ticket
                          « Téléchargement impossible (403) »
  GET  /control?picker=disabled|normal   (bascule de mode)
  GET  /state                            (lecture du mode courant)

Port 9902 (la V44 utilise 9901 — exécution parallèle possible).
"""
import json
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

STATE = {'picker': 'disabled', 'session': 'IN_PROGRESS'}

VALID_TOKEN = 'at-stub-v45'
# PNG 1x1 transparent (bytes de photo de test — PNG canonique V44)
import base64 as _b64
PNG = _b64.b64decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
)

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
            if 'session' in q:
                STATE['session'] = q['session'][0]
            self._json(200, STATE)
        elif self.path.startswith('/state'):
            self._json(200, STATE)
        elif self.path.startswith('/v1/mediaItems'):
            # liste PickedMediaItem de la session (v46 — sync)
            self._json(200, {
                'mediaItems': [
                    {
                        'id': 'photo-stub-1',
                        'type': 'PHOTO',
                        'mediaFile': {
                            'baseUrl': 'http://127.0.0.1:9902/download/photo-famille-1.jpg',
                            'mimeType': 'image/jpeg',
                            'filename': 'photo-famille-1.jpg',
                        },
                    },
                    {
                        'id': 'photo-stub-2',
                        'type': 'PHOTO',
                        'mediaFile': {
                            'baseUrl': 'http://127.0.0.1:9902/download/photo-famille-2.jpg',
                            'mimeType': 'image/jpeg',
                            'filename': 'photo-famille-2.jpg',
                        },
                    },
                ],
                'nextPageToken': '',
            })
        elif self.path.startswith('/download/'):
            # CDN Google simulé : applique STRICTEMENT la doc Picker API
            path = self.path.split('?')[0]           # /download/name=w1600-h1600
            auth = self.headers.get('Authorization', '')
            name = path[len('/download/'):]
            suffix = name[name.rfind('='):] if '=' in name else ''
            # règle 1 : header Bearer EXIGÉ (Library API ≠ Picker API)
            if auth != f'Bearer {VALID_TOKEN}':
                self._json(403, {'error': {
                    'code': 403,
                    'message': ('Requests to a PickedMediaItem.mediaFile baseUrl '
                                'must include an Authorization header with a '
                                'valid OAuth 2.0 bearer token.'),
                    'status': 'PERMISSION_DENIED',
                }})
                return
            # règle 2 : paramètre `=d` OU les DEUX dimensions `=w…-h…`
            if not (re.fullmatch(r'=d', suffix) or re.fullmatch(r'=w\d+-h\d+', suffix)):
                self._json(403, {'error': {
                    'code': 403,
                    'message': (f'Invalid URL parameter {suffix!r}: specify a '
                                'download parameter (=d) or both width and '
                                'height (=w…-h…).'),
                    'status': 'INVALID_ARGUMENT',
                }})
                return
            body = PNG
            self.send_response(200)
            self.send_header('Content-Type', 'image/png')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path.startswith('/v1/sessions/'):
            payload = {
                'id': 'sess-stub-v45',
                'pickerUri': 'https://photos.google.com/picker/stub',
            }
            if STATE.get('session') == 'PICKED':
                payload['state'] = 'PICKED'
                payload['pickedMediaItemList'] = {
                    'mediaItemIds': ['photo-stub-1', 'photo-stub-2'],
                }
            else:
                payload['state'] = 'IN_PROGRESS'
            self._json(200, payload)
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
    import sys
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 9902
    server = ThreadingHTTPServer(('127.0.0.1', port), Handler)
    print(f'Stub Google V45/V46 prêt sur http://127.0.0.1:{port}', flush=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    threading.Event().wait()
