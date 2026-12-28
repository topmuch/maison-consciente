#!/usr/bin/env python3
"""TEST V45 — « Photos Picker API has not been used in project … »
traduit en erreur structurée GOOGLE_API_DISABLED avec lien d'activation
DIRECT (bannière rouge « Activer la Photos Picker API » dans la carte).

Build PRODUCTION standalone (port 3100), Google stubbé sur :9902 avec
le message EXACT du ticket utilisateur.

  T1  Statut : connecté, needsReconnect=false (API désactivée ≠
      autorisation obsolète — rien à réautoriser)
  T2  open-picker (API désactivée) → 403 code=GOOGLE_API_DISABLED,
      message français, enableUrl EXACT avec project=71775542534
  T3  Après l'erreur : needsReconnect TOUJOURS false (la connexion
      Google reste valide)
  T4  API activée (stub normal) → open-picker CRÉE la session
      (sessionId + pickerUri) — l'utilisateur n'a RIEN à reconnecter
  T5  Régression : API protégée sans session → 401
"""
import json
import os
import signal
import sqlite3
import subprocess
import sys
import time
import urllib.request
from http.cookiejar import CookieJar

REPO = '/home/z/my-project/work/maison-consciente'
DB = f'{REPO}/prisma/dev-v45.db'
BASE = 'http://127.0.0.1:3100'
STUB = 'http://127.0.0.1:9902'
PORT = 3100
results = []


def record(ok, test_id, detail):
    results.append({'id': test_id, 'ok': bool(ok), 'detail': detail})
    print(('PASS  ' if ok else 'FAIL  ') + test_id + '  → ' + detail[:160], flush=True)


def http(url, payload=None, session=None, method=None):
    """Requête HTTP simple → (status, json|text). Auth via header
    x-session-id (fallback officiel du guard, cf. lucia.ts:200)."""
    headers = {'Content-Type': 'application/json'}
    if session:
        headers['x-session-id'] = session
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            body = res.read().decode()
            try:
                return res.status, json.loads(body), res.headers.get('Set-Cookie', '')
            except json.JSONDecodeError:
                return res.status, body, res.headers.get('Set-Cookie', '')
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        try:
            return e.code, json.loads(body), e.headers.get('Set-Cookie', '')
        except json.JSONDecodeError:
            return e.code, body, e.headers.get('Set-Cookie', '')


def stub(mode):
    http(f'{STUB}/control?picker={mode}')


# ── 0. Base de test ──────────────────────────────────────────────
print('── Préparation (db + serveurs) ──', flush=True)
if os.path.exists(DB):
    os.remove(DB)
env = dict(os.environ, DATABASE_URL=f'file:{DB}')
subprocess.run(['npx', 'prisma', 'db', 'push', '--skip-generate'],
               cwd=REPO, env=env, capture_output=True, timeout=120, check=True)
print('db prisma créée', flush=True)

stub_proc = subprocess.Popen([sys.executable, f'{REPO}/scripts/stub-google-api-disabled-v45.py'],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
server_proc = None
try:
    time.sleep(1.0)
    stub('disabled')  # état initial : API désactivée
    _, state, _ = http(f'{STUB}/state')
    assert state['picker'] == 'disabled', state

    # ── Serveur standalone production ──
    server_env = dict(
        os.environ,
        DATABASE_URL=f'file:{DB}',
        GOOGLE_CLIENT_ID='stub-client-id',
        GOOGLE_CLIENT_SECRET='stub-secret',
        GOOGLE_OAUTH_TOKEN_URL=f'{STUB}/token',
        GOOGLE_PICKER_API_BASE=f'{STUB}/v1',
        PORT=str(PORT),
        HOSTNAME='127.0.0.1',
        NODE_ENV='production',
    )
    server_proc = subprocess.Popen(
        ['node', f'{REPO}/.next/standalone/work/maison-consciente/server.js'],
        env=server_env, stdout=subprocess.DEVNULL,
        stderr=open('/tmp/server-v45.log', 'w'))
    up = False
    for _ in range(40):
        time.sleep(0.5)
        try:
            st, body, _ = http(f'{BASE}/api/health')
            if st == 200:
                up = True
                break
        except (urllib.error.URLError, ConnectionError, OSError):
            continue
    if not up:
        print(open('/tmp/server-v45.log').read()[-1500:], flush=True)
        raise RuntimeError('serveur standalone jamais prêt (log ci-dessus)')
    record(True, 'T0.health', f'/api/health {st} — {str(body)[:80]}')
    version_ok = 'v45' in str(body)
    record(version_ok, 'T0.version', f'version exposée : {str(body)[:90]}')

    # ── Session dashboard (header x-session-id — fallback du guard) ──
    email = 'admin@maison-consciente.com'
    password = 'MaisonAdmin2025!'
    st, body, _ = http(f'{BASE}/api/auth/login', {'email': email, 'password': password})
    if st != 200:
        st, body, _ = http(f'{BASE}/api/auth/register', {
            'email': email, 'name': 'Admin Test', 'password': password,
            'householdName': 'Foyer Test V45'})
        record(st in (200, 201), 'T0.register', f'register {st} — {str(body)[:80]}')
        st, body, _ = http(f'{BASE}/api/auth/login', {'email': email, 'password': password})
    session = (body.get('sessionId') if isinstance(body, dict) else '') or ''
    record(st == 200 and bool(session), 'T0.login', f'login {st} — x-session-id {session[:20]}…')

    # ── Semis : connexion Google « valide » (scope Picker accordé) ──
    con = sqlite3.connect(DB)
    row = con.execute('SELECT id, settings FROM Household LIMIT 1').fetchone()
    house_id = row[0]
    settings = json.loads(row[1]) if row[1] else {}
    settings['googlePhotos'] = {
        'refreshTokenEnc': 'plain:rt-stub-v45',
        'email': 'famille@test-maellis.fr',
        'pickedIds': [],
        'syncedMap': {},
        'grantedScopes': (
            'https://www.googleapis.com/auth/photospicker.mediaitems.readonly openid email'
        ),
    }
    con.execute('UPDATE Household SET settings=? WHERE id=?',
                (json.dumps(settings), house_id))
    con.commit()
    con.close()
    print(f'foyer {house_id[:8]}… semé (connexion Google avec scope Picker)', flush=True)

    # ── T1 : statut — connecté, PAS needsReconnect ──
    st, body, _ = http(f'{BASE}/api/photos/google', session=session)
    record(
        st == 200 and body.get('connected') is True and body.get('needsReconnect') is False,
        'T1.statut-needsReconnect-false',
        f'GET statut {st} — connected={body.get("connected")}, '
        f'needsReconnect={body.get("needsReconnect")}'
    )

    # ── T2 : open-picker avec API DÉSACTIVÉE → GOOGLE_API_DISABLED ──
    st, body, _ = http(f'{BASE}/api/photos/google', {'action': 'open-picker'}, session=session)
    ok_t2 = (
        st == 403
        and body.get('code') == 'GOOGLE_API_DISABLED'
        and 'n\'est pas encore activée' in body.get('error', '')
        and '71775542534' in body.get('enableUrl', '')
        and 'photospicker.googleapis.com' in body.get('enableUrl', '')
    )
    record(ok_t2, 'T2.api-disabled-mappee',
           f'POST open-picker {st} — code={body.get("code")}, '
           f'enableUrl={str(body.get("enableUrl"))[:100]}')
    record(
        'Enable it by visiting' not in body.get('error', '') and 'has not been used' not in body.get('error', ''),
        'T2b.pas-danglais-brut',
        'le message utilisateur ne contient plus l\'erreur Google brute'
    )

    # ── T3 : la connexion reste valide (pas de réautorisation exigée) ──
    st, body, _ = http(f'{BASE}/api/photos/google', session=session)
    record(
        st == 200 and body.get('needsReconnect') is False and body.get('connected') is True,
        'T3.connexion-intacte-apres-erreur',
        f'GET statut {st} — needsReconnect={body.get("needsReconnect")} '
        f'(l\'erreur API ne force PAS de réautorisation)'
    )

    # ── T4 : API activée (mode normal) → la session se crée SANS reconnexion ──
    stub('normal')
    st, body, _ = http(f'{BASE}/api/photos/google', {'action': 'open-picker'}, session=session)
    record(
        st == 200 and body.get('success') is True and bool(body.get('sessionId')) and bool(body.get('pickerUri')),
        'T4.api-activee-session-creee',
        f'POST open-picker {st} — sessionId={str(body.get("sessionId"))[:30]}, '
        f'pickerUri={str(body.get("pickerUri"))[:50]}'
    )
    con = sqlite3.connect(DB)
    settings = json.loads(con.execute('SELECT settings FROM Household WHERE id=?', (house_id,)).fetchone()[0])
    con.close()
    record(
        settings.get('googlePhotos', {}).get('lastSessionId') == body.get('sessionId'),
        'T4b.lastSessionId-memorise',
        'lastSessionId stocké — « Synchroniser » opérationnel'
    )

    # ── T5 : régression — API protégée sans session ──
    st, body, _ = http(f'{BASE}/api/photos/google', {'action': 'open-picker'})
    record(st == 401, 'T5.sans-session-401', f'POST sans cookie {st}')

finally:
    for p in (server_proc, stub_proc):
        if p:
            p.send_signal(signal.SIGTERM)

npass = sum(1 for r in results if r['ok'])
print(f'\n═══ RÉSULTAT V45 : {npass}/{len(results)} PASS ═══', flush=True)
json.dump(results, open(f'{REPO}/evidence/v45-picker-api-active/results.json', 'w'),
          indent=2, ensure_ascii=False)
sys.exit(0 if npass == len(results) else 1)
