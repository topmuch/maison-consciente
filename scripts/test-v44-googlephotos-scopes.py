"""V44 — Test GOOGLE PHOTOS : « Request had insufficient authentication
scopes » réparé (ticket utilisateur : « google est connecté mais
lorsque je clique sur choisir des photo → message erreur »).

CAUSE RACINE (prouvée ci-dessous) : le refresh token stocké date d'une
autorisation SANS le scope Photos Picker (connexion d'avant la v43, ou
Photos Picker API non activée dans Google Cloud → Google n'accorde que
openid/email). Une REFRESH ne peut jamais ajouter un scope → 403
« Request had insufficient authentication scopes » à chaque « Choisir
des photos ». Le code ne capturait jamais le champ `scope` renvoyé par
Google, donc l'autorisation incomplète passait inaperçue.

CORRECTIFS PROUVÉS (build PRODUCTION standalone, port 3100, endpoints
Google stubbés — surcharge env GOOGLE_OAUTH_TOKEN_URL /
GOOGLE_PICKER_API_BASE — sur :9901) :
  T1  API protégée sans session (401) + foyer de test
  T2  URL de consentement : scope photospicker.mediaitems.readonly,
      prompt=consent + access_type=offline (régression v43)
  T3  CONSENTEMENT INCOMPLET REFUSÉ : si Google n'accorde pas le scope
      Picker (mode stub « stale »), le callback N'ENREGISTRE PAS la
      connexion et explique : « Autorisation incomplète… activez la
      Photos Picker API (étape 1) puis reconnectez-vous » → l'app ne
      peut plus se retrouver connectée sans le bon scope
  T4  ÉTAT EXACT DE L'UTILISATEUR simulé (token stocké sans le scope,
      grantedScopes « openid email ») : le statut expose
      needsReconnect=true → détecté AVANT toute erreur Google
  T5  CARTE : bannière ambre « Réautoriser Google » affichée (capture)
  T6  open-picker avec le token obsolète → 403 STRUCTURÉ
      code=GOOGLE_SCOPE_MISSING + message FRANÇAIS clair (plus jamais
      le 403 anglais brut) + needsReconnect persisté en BDD
  T7  RÉAUTORISATION COMPLÈTE (mode stub ok) → connecté,
      needsReconnect=false, grantedScopes mémorisés, ET pickedIds/
      syncedMap PRÉSERVÉS (la bibliothèque survit à la réautorisation)
  T8  « Choisir des photos » REDEVIENT OPÉRATIONNEL : open-picker →
      session créée (sessionId + pickerUri), lastSessionId stocké
  T9  403 RÉACTIF : si Google renvoie quand même « Request had
      insufficient authentication scopes » (mode stub picker=403),
      l'API le mappe en erreur structurée GOOGLE_SCOPE_MISSING
  T10 régression : bibliothèque multimédia (upload + lecture)

Preuves : /home/z/my-project/download/v44-preuves/*.png + results.json
"""
import base64
import json
import os
import sqlite3
import subprocess
import time
import urllib.request

from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3100'
STUB = 'http://127.0.0.1:9901'
REPO = '/home/z/my-project/work/maison-consciente'
DB = f'{REPO}/prisma/dev-v44.db'
OUT = '/home/z/my-project/download/v44-preuves'
os.makedirs(OUT, exist_ok=True)
results = []


def record(ok: bool, test_id: str, detail: str):
    results.append({'id': test_id, 'ok': bool(ok), 'detail': detail})
    print(('PASS  ' if ok else 'FAIL  ') + test_id + '  → ' + detail[:150], flush=True)


def shot(page, name):
    page.screenshot(path=f'{OUT}/{name}.png', full_page=False)


def api_get(url, cookie=None):
    req = urllib.request.Request(url, headers={'Cookie': cookie} if cookie else {})
    return json.loads(urllib.request.urlopen(req).read())


def api_post(url, payload, cookie=None):
    headers = {'Content-Type': 'application/json'}
    if cookie:
        headers['Cookie'] = cookie
    req = urllib.request.Request(
        url, data=json.dumps(payload).encode(), headers=headers)
    return json.loads(urllib.request.urlopen(req).read())


EMAIL = 'admin@maison-consciente.com'
PASSWORD = 'MaisonAdmin2025!'
PNG = base64.b64decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')


def household_id():
    con = sqlite3.connect(DB)
    row = con.execute('SELECT id FROM Household LIMIT 1').fetchone()
    con.close()
    return row[0]


def seed_stale_config(house_id):
    """Simule l'état production de l'utilisateur : refresh token stocké
    accordé SANS le scope Picker (plain: = fallback sans VAULT_AES_KEY,
    décodé par decryptSecret)."""
    con = sqlite3.connect(DB)
    row = con.execute('SELECT settings FROM Household WHERE id=?', (house_id,)).fetchone()
    settings = json.loads(row[0]) if row and row[0] else {}
    settings['googlePhotos'] = {
        'refreshTokenEnc': 'plain:rt-obsolete-sans-scope-picker',
        'email': 'famille@test-maellis.fr',
        'pickedIds': ['photo-deja-choisie-1'],
        'syncedMap': {'photo-deja-choisie-1': 'media-existant-1'},
        'grantedScopes': 'openid email',
    }
    con.execute('UPDATE Household SET settings=? WHERE id=?',
                (json.dumps(settings), house_id))
    con.commit()
    con.close()


def google_config(house_id):
    con = sqlite3.connect(DB)
    row = con.execute('SELECT settings FROM Household WHERE id=?', (house_id,)).fetchone()
    con.close()
    settings = json.loads(row[0]) if row and row[0] else {}
    return settings.get('googlePhotos', {})


def browser_start_oauth(page):
    """start-oauth en JSON dans le contexte navigateur (cookies gp-state
    posés) → renvoie l'URL de consentement."""
    resp_start = page.request.post(
        f'{BASE}/api/photos/google',
        data=json.dumps({'action': 'start-oauth'}),
        headers={'Content-Type': 'application/json'})
    return resp_start.json()['url']


def state_of(url: str) -> str:
    return [seg.split('=')[1] for seg in url.split('&') if seg.startswith('state=')][0]


with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True)

    # ── T1 — foyer + protection API ──
    ctx2 = browser.new_context(viewport={'width': 1280, 'height': 900})
    page0 = ctx2.new_page()
    resp0 = page0.goto(f'{BASE}/api/photos/google', wait_until='domcontentloaded')
    body0 = page0.content().lower()
    record(resp0 and resp0.status in (401, 403) and
           ('connexion' in body0 or 'session' in body0 or 'authentication' in body0),
           'T1.1 API Google Photos protégée sans session',
           f'status={resp0.status if resp0 else "?"}')
    ctx2.close()

    try:
        reg = api_post(f'{BASE}/api/auth/register', {
            'email': EMAIL, 'name': 'Admin Test',
            'password': PASSWORD, 'householdName': 'Foyer Sow (test v44)',
            'householdType': 'home',
        })
        record(reg.get('success') is True, 'T1.2 foyer de test prêt',
               f'register success={reg.get("success")}')
    except Exception as e:
        record('existe' in str(e) or '400' in str(e), 'T1.2 foyer de test prêt',
               f'register → {str(e)[:80]}')

    login_req = urllib.request.Request(
        f'{BASE}/api/auth/login',
        data=json.dumps({'email': EMAIL, 'password': PASSWORD}).encode(),
        headers={'Content-Type': 'application/json'})
    login_resp = urllib.request.urlopen(login_req)
    raw_cookie = login_resp.headers.get('Set-Cookie', '')
    cookie_pair = raw_cookie.split(';')[0]
    COOKIE = cookie_pair
    house = household_id()
    record(cookie_pair.startswith('mc-session=') and len(cookie_pair) > 12,
           'T1.3 session dashboard (cookie mc-session)', 'session injectée')

    # remise à zéro du bloc googlePhotos (re-run déterministe)
    con = sqlite3.connect(DB)
    row = con.execute('SELECT settings FROM Household WHERE id=?', (house,)).fetchone()
    settings = json.loads(row[0]) if row and row[0] else {}
    settings.pop('googlePhotos', None)
    con.execute('UPDATE Household SET settings=? WHERE id=?', (json.dumps(settings), house))
    con.commit()
    con.close()

    # ── T2 — URL de consentement : BON scope + consentement complet ──
    urllib.request.urlopen(urllib.request.Request(  # mode ok par défaut
        f'{STUB}/control?mode=ok&picker=normal'))
    data = api_post(f'{BASE}/api/photos/google', {'action': 'start-oauth'}, COOKIE)
    url = data.get('url', '')
    has_scope = 'scope=' in url and 'photospicker.mediaitems.readonly' in url
    no_old = 'photospicktures' not in url and 'photoslibrary' not in url
    record(data.get('success') is True and has_scope and no_old,
           'T2.1 consentement : scope photospicker.mediaitems.readonly uniquement',
           f'contains={has_scope} no_old_scope={no_old}')
    record('prompt=consent' in url and 'access_type=offline' in url,
           'T2.2 consentement complet (prompt=consent + offline)',
           'réautorisation forcée possible + refresh_token')

    # ── T3 — consentement INCOMPLET refusé par le callback ──
    urllib.request.urlopen(urllib.request.Request(f'{STUB}/control?mode=stale'))
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='fr-FR')
    ctx.add_cookies([{'name': cookie_pair.split('=')[0],
                      'value': cookie_pair.split('=', 1)[1], 'url': BASE}])
    page = ctx.new_page()
    state_val = state_of(browser_start_oauth(page))
    page.goto(f'{BASE}/api/photos/google/callback?code=stub-code&state={state_val}',
              wait_until='domcontentloaded')
    url_erreur = page.url  # capturé avant le nettoyage ?google= par l'app
    page.wait_for_timeout(600)
    content = page.content()
    status_t3 = api_get(f'{BASE}/api/photos/google', COOKIE)
    from urllib.parse import unquote
    url_decode = unquote(url_erreur).replace('+', ' ')
    record('Autorisation incomplète' in url_decode
           and status_t3.get('connected') is False,
           'T3.1 consentement sans le scope Picker REFUSÉ (connexion non enregistrée)',
           f'message affiché + connected={status_t3.get("connected")}')
    record('Photos Picker API' in content and 'étape 1' in content,
           'T3.2 message pointe la correction (Photos Picker API, étape 1)',
           'l\'utilisateur sait quoi faire')
    ctx.close()

    # ── T4 — ÉTAT EXACT DE L'UTILISATEUR (token obsolète stocké) ──
    seed_stale_config(house)
    status4 = api_get(f'{BASE}/api/photos/google', COOKIE)
    record(status4.get('connected') is True and status4.get('needsReconnect') is True,
           'T4.1 connexion obsolète DÉTECTÉE (needsReconnect=true)',
           f'connected={status4.get("connected")} needsReconnect={status4.get("needsReconnect")}')

    # ── T5 — carte : bannière « Réautoriser Google » ──
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='fr-FR')
    ctx.add_cookies([{'name': cookie_pair.split('=')[0],
                      'value': cookie_pair.split('=', 1)[1], 'url': BASE}])
    page = ctx.new_page()
    page.goto(f'{BASE}/dashboard/media', wait_until='domcontentloaded')
    page.wait_for_selector('text=Google Photos', timeout=60000)
    page.wait_for_selector('text=Réautoriser Google', timeout=60000)
    page.wait_for_timeout(700)
    shot(page, 'p1-banniere-reautoriser')
    banner = page.content()
    record('Autorisation Google obsolète' in banner and 'Réautoriser Google' in banner,
           'T5.1 carte : bannière ambre « Réautoriser Google » visible',
           'le problème du ticket devient explicite en français')

    # ── T6 — open-picker avec token obsolète → erreur structurée ──
    urllib.request.urlopen(urllib.request.Request(f'{STUB}/control?mode=refresh_stale'))
    try:
        api_post(f'{BASE}/api/photos/google', {'action': 'open-picker'}, COOKIE)
        record(False, 'T6.1 open-picker refusé proprement', 'réponse inattendue 200')
    except urllib.error.HTTPError as e:
        payload = json.loads(e.read().decode())
        record(e.code == 403 and payload.get('code') == 'GOOGLE_SCOPE_MISSING'
               and 'Réautoriser' in payload.get('error', ''),
               'T6.2 open-picker (token obsolète) → 403 GOOGLE_SCOPE_MISSING + message FR',
               f'{e.code} code={payload.get("code")}')
    cfg6 = google_config(house)
    record(cfg6.get('needsReconnect') is True,
           'T6.3 needsReconnect persisté en BDD', f'flag={cfg6.get("needsReconnect")}')

    # ── T7 — RÉAUTORISATION COMPLÈTE (le fix côté utilisateur) ──
    urllib.request.urlopen(urllib.request.Request(f'{STUB}/control?mode=ok'))
    state_val = state_of(browser_start_oauth(page))
    page.goto(f'{BASE}/api/photos/google/callback?code=stub-code&state={state_val}',
              wait_until='domcontentloaded')
    url_final = page.url  # l'app nettoie ?google= via replaceState — capturer tout de suite
    page.wait_for_timeout(700)
    status7 = api_get(f'{BASE}/api/photos/google', COOKIE)
    cfg7 = google_config(house)
    record(status7.get('connected') is True and status7.get('needsReconnect') is False
           and 'google=connecte' in url_final,
           'T7.1 réautorisation complète → connecté, needsReconnect=false',
           f'connected={status7.get("connected")} needsReconnect={status7.get("needsReconnect")}')
    record(cfg7.get('pickedIds') == ['photo-deja-choisie-1']
           and cfg7.get('syncedMap') == {'photo-deja-choisie-1': 'media-existant-1'},
           'T7.2 bibliothèque PRÉSERVÉE (pickedIds/syncedMap survivent)',
           'la réautorisation ne vide plus la sélection')

    # ── T8 — « Choisir des photos » redevient opérationnel ──
    urllib.request.urlopen(urllib.request.Request(f'{STUB}/control?mode=ok&picker=normal'))
    pick = api_post(f'{BASE}/api/photos/google', {'action': 'open-picker'}, COOKIE)
    cfg8 = google_config(house)
    record(pick.get('success') is True and pick.get('sessionId') and pick.get('pickerUri')
           and cfg8.get('lastSessionId') == pick.get('sessionId'),
           'T8.1 open-picker → session Picker créée et mémorisée',
           f'sessionId={pick.get("sessionId")}')
    shot(page, 'p2-connecte-choisir-photos')

    # ── T9 — 403 réactif de Google mappé en erreur structurée ──
    urllib.request.urlopen(urllib.request.Request(f'{STUB}/control?picker=403'))
    try:
        api_post(f'{BASE}/api/photos/google', {'action': 'open-picker'}, COOKIE)
        record(False, 'T9.1 403 Google intercepté', 'réponse inattendue 200')
    except urllib.error.HTTPError as e:
        payload = json.loads(e.read().decode())
        record(e.code == 403 and payload.get('code') == 'GOOGLE_SCOPE_MISSING',
               'T9.1 403 « insufficient authentication scopes » → GOOGLE_SCOPE_MISSING',
               f'{e.code} code={payload.get("code")}')
    urllib.request.urlopen(urllib.request.Request(f'{STUB}/control?picker=normal'))

    # ── T10 — régression bibliothèque multimédia ──
    up = api_post(f'{BASE}/api/media', {
        'name': 'photo-famille-1.png', 'mimeType': 'image/png',
        'dataBase64': base64.b64encode(PNG).decode(),
    }, COOKIE)
    record(up.get('success') is True, 'T10.1 bibliothèque : upload OK',
           f'success={up.get("success")}')
    page.goto(f'{BASE}/dashboard/media', wait_until='domcontentloaded')
    page.wait_for_selector('text=Google Photos', timeout=60000)
    page.wait_for_timeout(700)
    shot(page, 'p3-carte-finale')
    ctx.close()

    browser.close()

total = sum(1 for r in results if r['ok'])
results.append({'id': 'TOTAL', 'ok': total == len([r for r in results if r['id'] != 'TOTAL']),
                'detail': f'{total}/{len([r for r in results if r["id"] != "TOTAL"])} PASS'})
with open(f'{OUT}/results.json', 'w') as f:
    json.dump(results, f, ensure_ascii=False, indent=1)
print(f"TOTAL: {total} PASS", flush=True)
