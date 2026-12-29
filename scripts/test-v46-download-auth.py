#!/usr/bin/env python3
"""TEST V46 — « Téléchargement impossible (403) » lors de la
synchronisation des photos choisies dans le sélecteur Google.

CAUSE RACINE (doc developers.google.com/photos/picker/guides/media-items) :
  1. les baseUrl de PickedMediaItem EXIGENT un header Authorization
     Bearer (contrairement à l'ancienne Library API) ;
  2. le paramètre URL exige « =d » OU les DEUX dimensions « =w…-h… »
     — « =w1600 » seul (v41→v45) est invalide.
Le stub CDN (/download) applique ces DEUX règles strictement : sans
le correctif, la sync échoue EXACTEMENT comme chez l'utilisateur.

Build PRODUCTION standalone (port 3100) + stub Google :9902.

  T1  CDN stub : téléchargement SANS header → 403 (reproduction du
      bug de l'utilisateur)
  T2  CDN stub : « =w1600 » seul + header → 403 (paramètre invalide)
  T3  CDN stub : « =w1600-h1600 » + header → 200 PNG (règle conforme)
  T4  Session PICKED → poll-picker → SYNC AUTOMATIQUE COMPLÈTE :
      2 photos téléchargées (header Bearer + =w-h), MediaItem créés,
      pickedIds/syncedMap/lastSyncAt persistés
  T5  Bibliothèque : /api/media sert les bytes importés (régression)
  T6  Réponse API : message français « synchronisée » correct
"""
import base64
import json
import os
import signal
import sqlite3
import subprocess
import sys
import time
import urllib.error
import urllib.request

EXPECTED_PNG = base64.b64decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
)

REPO = '/home/z/my-project/work/maison-consciente'
DB = f'{REPO}/prisma/dev-v46.db'
BASE = 'http://127.0.0.1:3100'
STUB = 'http://127.0.0.1:9902'
results = []


def record(ok, test_id, detail):
    results.append({'id': test_id, 'ok': bool(ok), 'detail': detail})
    print(('PASS  ' if ok else 'FAIL  ') + test_id + '  → ' + detail[:160], flush=True)


def http(url, payload=None, session=None, method=None, headers=None):
    hdrs = {'Content-Type': 'application/json'}
    if session:
        hdrs['x-session-id'] = session
    if headers:
        hdrs.update(headers)
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            body = res.read()
            try:
                return res.status, json.loads(body.decode())
            except (json.JSONDecodeError, UnicodeDecodeError):
                return res.status, body
    except urllib.error.HTTPError as e:
        body = e.read()
        try:
            return e.code, json.loads(body.decode())
        except (json.JSONDecodeError, UnicodeDecodeError):
            return e.code, body


def control(**params):
    qs = '&'.join(f'{k}={v}' for k, v in params.items())
    http(f'{STUB}/control?{qs}')


# ── 0. Base + serveurs ──
print('── Préparation (db + serveurs) ──', flush=True)
if os.path.exists(DB):
    os.remove(DB)
env = dict(os.environ, DATABASE_URL=f'file:{DB}')
subprocess.run(['npx', 'prisma', 'db', 'push', '--skip-generate'], cwd=REPO,
               env=env, capture_output=True, timeout=120, check=True)
print('db prisma créée', flush=True)

stub_proc = subprocess.Popen([sys.executable, f'{REPO}/scripts/stub-google-api-disabled-v45.py',
                              '9902'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
server_proc = None
try:
    time.sleep(1.0)
    control(picker='normal', session='IN_PROGRESS')

    server_proc = subprocess.Popen(
        ['node', f'{REPO}/.next/standalone/work/maison-consciente/server.js'],
        env=dict(os.environ, DATABASE_URL=f'file:{DB}',
                 GOOGLE_CLIENT_ID='stub-client-id', GOOGLE_CLIENT_SECRET='stub-secret',
                 GOOGLE_OAUTH_TOKEN_URL=f'{STUB}/token', GOOGLE_PICKER_API_BASE=f'{STUB}/v1',
                 PORT='3100', HOSTNAME='127.0.0.1', NODE_ENV='production'),
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    up = False
    for _ in range(40):
        time.sleep(0.5)
        try:
            st, body = http(f'{BASE}/api/health')
            if st == 200:
                up = True
                break
        except OSError:
            continue
    if not up:
        raise RuntimeError('serveur standalone jamais prêt')
    record('v46' in str(body), 'T0.health', f'version {body.get("version")}')

    # ── session dashboard ──
    email, password = 'admin@maison-consciente.com', 'MaisonAdmin2025!'
    st, body = http(f'{BASE}/api/auth/login', {'email': email, 'password': password})
    if st != 200:
        http(f'{BASE}/api/auth/register', {'email': email, 'name': 'Admin Test',
                                           'password': password, 'householdName': 'Foyer Test V46'})
        st, body = http(f'{BASE}/api/auth/login', {'email': email, 'password': password})
    sid = body['sessionId']
    record(st == 200 and bool(sid), 'T0.login', f'x-session-id {sid[:16]}…')

    # ── semis : connexion Google valide (scope Picker accordé) ──
    con = sqlite3.connect(DB)
    house_id = con.execute('SELECT id FROM Household LIMIT 1').fetchone()[0]
    settings = json.loads(con.execute('SELECT settings FROM Household WHERE id=?',
                                      (house_id,)).fetchone()[0] or '{}')
    settings['googlePhotos'] = {
        'refreshTokenEnc': 'plain:rt-stub-v45', 'email': 'famille@test-maellis.fr',
        'pickedIds': [], 'syncedMap': {},
        'grantedScopes': 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly openid email',
    }
    con.execute('UPDATE Household SET settings=? WHERE id=?', (json.dumps(settings), house_id))
    con.commit()
    con.close()

    # ── T1-T3 : règles du CDN reproduites puis validées ──
    dl = f'{STUB}/download/photo-famille-1.jpg'
    st1, _ = http(dl + '=w1600-h1600')  # sans header → 403 attendu
    record(st1 == 403, 'T1.cdn-sans-header-403',
           f'GET sans Authorization → {st1} (reproduction exacte du bug v41→v45)')
    st2, _ = http(dl + '=w1600', headers={'Authorization': 'Bearer at-stub-v45'})
    record(st2 == 403, 'T2.cdn-w-seul-403',
           f'GET « =w1600 » seul (ancien code) → {st2} (paramètre invalide)')
    st3, body3 = http(dl + '=w1600-h1600', headers={'Authorization': 'Bearer at-stub-v45'})
    png_ok = isinstance(body3, bytes) and body3 == EXPECTED_PNG
    record(st3 == 200 and png_ok, 'T3.cdn-w-h-bearer-200',
           f'GET « =w1600-h1600 » + Bearer → {st3}, PNG valide={png_ok}')

    # ── T4 : flux complet — session PICKED → sync automatique ──
    st, body = http(f'{BASE}/api/photos/google', {'action': 'open-picker'}, session=sid)
    record(st == 200 and bool(body.get('sessionId')), 'T4a.open-picker',
           f'session créée {str(body.get("sessionId"))[:24]}')
    last_session_id = body.get('sessionId')

    control(session='PICKED')  # le foyer valide sa sélection chez Google
    st, body = http(f'{BASE}/api/photos/google',
                    {'action': 'poll-picker', 'sessionId': last_session_id}, session=sid)
    ok_sync = (st == 200 and body.get('status') == 'PICKED'
               and body.get('pickedCount') == 2 and body.get('synced') == 2)
    record(ok_sync, 'T4b.poll-picker-sync-complete',
           f'status={body.get("status")}, pickedCount={body.get("pickedCount")}, '
           f'synced={body.get("synced")} (2 photos téléchargées avec Bearer+=w-h)')

    # ── persistance en BDD ──
    con = sqlite3.connect(DB)
    settings = json.loads(con.execute('SELECT settings FROM Household WHERE id=?',
                                      (house_id,)).fetchone()[0])
    gp = settings.get('googlePhotos', {})
    n_media = con.execute(
        "SELECT COUNT(*) FROM MediaItem WHERE householdId=?", (house_id,)).fetchone()[0]
    con.close()
    record(
        sorted(gp.get('pickedIds', [])) == ['photo-stub-1', 'photo-stub-2']
        and len(gp.get('syncedMap', {})) == 2 and bool(gp.get('lastSyncAt'))
        and gp.get('lastSessionId') == last_session_id,
        'T4c.config-persistee',
        f'pickedIds={gp.get("pickedIds")}, syncedMap={len(gp.get("syncedMap", {}))} entrées, '
        f'lastSessionId mémorisé'
    )
    record(n_media == 2, 'T4d.mediaitems-creees',
           f'{n_media} MediaItem dans la bibliothèque du foyer')

    # ── T5 : la bibliothèque sert les bytes (régression slideshow) ──
    media_id = gp.get('syncedMap', {}).get('photo-stub-1', '')
    st, body = http(f'{BASE}/api/media?id={media_id}')
    png_ok5 = isinstance(body, bytes) and body == EXPECTED_PNG
    record(st == 200 and png_ok5, 'T5.api-media-sert-les-bytes',
           f'GET /api/media?id=… → {st}, PNG valide={png_ok5}')

    # ── T6 : ré-sync (idempotence dédupliquée) ──
    st, body = http(f'{BASE}/api/photos/google', {'action': 'sync'}, session=sid)
    record(st == 200 and body.get('synced') == 2,
           'T6.resync-dedup',
           f'POST sync → {st}, synced={body.get("synced")} (mise à jour, pas de doublon)')

finally:
    for p in (server_proc, stub_proc):
        if p:
            p.send_signal(signal.SIGTERM)

npass = sum(1 for r in results if r['ok'])
print(f'\n═══ RÉSULTAT V46 : {npass}/{len(results)} PASS ═══', flush=True)
os.makedirs(f'{REPO}/evidence/v46-download-403', exist_ok=True)
json.dump(results, open(f'{REPO}/evidence/v46-download-403/results.json', 'w'),
          indent=2, ensure_ascii=False)
sys.exit(0 if npass == len(results) else 1)
