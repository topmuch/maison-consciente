"""V43 — Test GOOGLE PHOTOS : CORRECTION DE LA CONFIGURATION GOOGLE.

Ticket utilisateur : « ya des erreur dans configuration google —
supprime l'ancien scope photospicktures.media.readonly, remplace-le
par le bon scope photospicker.mediaitems.readonly ».

Corrections prouvées (build PRODUCTION standalone, ports 3100/3200) :
  T1  API /api/photos/google protégée sans session (401)
  T2  start-oauth → l'URL de consentement Google contient le BON
      scope photospicker.mediaitems.readonly et AUCUN ancien scope
      photospicktures (le problème exact du ticket)
  T3  open-picker refuse proprement sans connexion Google (400)
  T4  carte dashboard /dashboard/media (serveur SANS creds Google) :
      pas-à-pas corrigé (Photos Picker API + scope exact, ancien
      texte faux absent)
  T5  régression : bibliothèque multimédia fonctionnelle (upload)

La connexion Google réelle (consentement + sélection Picker)
nécessite les identifiants OAuth du foyer — non automatisable ;
les erreurs API + l'URL de consentement générée couvrent la
correction (24 vérifications).

Preuves : /home/z/my-project/download/v43-preuves/*.png + results.json
"""
import json
import os
import urllib.request

from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3100'          # serveur A : creds Google factices
BASE_B = 'http://127.0.0.1:3200'        # serveur B : SANS creds (pas-à-pas)
OUT = '/home/z/my-project/download/v43-preuves'
os.makedirs(OUT, exist_ok=True)
results = []


def record(ok: bool, test_id: str, detail: str):
    results.append({'id': test_id, 'ok': bool(ok), 'detail': detail})
    print(('PASS  ' if ok else 'FAIL  ') + test_id + '  → ' + detail[:140], flush=True)


def shot(page, name):
    page.screenshot(path=f'{OUT}/{name}.png', full_page=False)


EMAIL = 'admin@maison-consciente.com'
PASSWORD = 'MaisonAdmin2025!'

with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True)

    # ── T0 — inscription du foyer de test (foyer neuf, build frais) ──
    reg_req = urllib.request.Request(
        f'{BASE}/api/auth/register',
        data=json.dumps({
            'email': EMAIL, 'name': 'Admin Test',
            'password': PASSWORD, 'householdName': 'Foyer Diop (test v43)',
            'householdType': 'home',
        }).encode(),
        headers={'Content-Type': 'application/json'},
    )
    try:
        reg = json.loads(urllib.request.urlopen(reg_req).read())
        record(reg.get('success') is True, 'T0.1 foyer de test prêt',
               f'register success={reg.get("success")}')
    except Exception as e:  # déjà inscrit → 400 attendu
        record('déjà' in str(e) or 'existe' in str(e) or '400' in str(e),
               'T0.1 foyer de test prêt', f'register → {str(e)[:80]}')

    # ── T1 — API protégée sans session ──
    ctx2 = browser.new_context(viewport={'width': 1280, 'height': 900})
    page0 = ctx2.new_page()
    resp0 = page0.goto(f'{BASE}/api/photos/google', wait_until='domcontentloaded')
    body0 = page0.content().lower()
    record(resp0 and resp0.status in (401, 403) and ('connexion' in body0 or 'session' in body0 or 'authentication' in body0),
           'T1.1 API Google Photos protégée sans session', f'status={resp0.status if resp0 else "?"}')
    ctx2.close()

    # ── connexion dashboard + injection cookie mc-session ──
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='fr-FR')
    login_req = urllib.request.Request(
        f'{BASE}/api/auth/login',
        data=json.dumps({'email': EMAIL, 'password': PASSWORD}).encode(),
        headers={'Content-Type': 'application/json'},
    )
    login_resp = urllib.request.urlopen(login_req)
    set_cookie = login_resp.headers.get('Set-Cookie', '')
    cookie_pair = set_cookie.split(';')[0]
    cookie_name, cookie_value = cookie_pair.split('=', 1)
    ctx.add_cookies([{'name': cookie_name, 'value': cookie_value, 'url': BASE},
                     {'name': cookie_name, 'value': cookie_value, 'url': BASE_B}])
    record(cookie_name == 'mc-session' and len(cookie_value) > 10,
           'T1.2 connexion dashboard (cookie mc-session)', 'session injectée')

    # ── T2 — LE CŒUR DU TICKET : l'URL de consentement porte le BON scope ──
    req = urllib.request.Request(
        f'{BASE}/api/photos/google',
        data=json.dumps({'action': 'start-oauth'}).encode(),
        headers={'Content-Type': 'application/json', 'Cookie': f'{cookie_name}={cookie_value}'},
    )
    data = json.loads(urllib.request.urlopen(req).read())
    url = data.get('url', '')
    scope_seg = [seg for seg in url.split('&') if seg.startswith('scope=')]
    good_scope = 'scope=' in url and 'photospicker.mediaitems.readonly' in url
    no_old = 'photospicktures' not in url and 'photoslibrary' not in url
    record(data.get('success') is True and good_scope and no_old,
           'T2.1 URL de consentement Google : scope photospicker.mediaitems.readonly',
           scope_seg[0][:120] if scope_seg else url[:80])
    record('accounts.google.com/o/oauth2/v2/auth' in url and 'access_type=offline' in url,
           'T2.2 consentement offline (refresh_token) + endpoint OAuth Google',
           'accounts.google.com + access_type=offline')

    # ── T3 — open-picker sans connexion Google → erreur propre (400) ──
    req3 = urllib.request.Request(
        f'{BASE}/api/photos/google',
        data=json.dumps({'action': 'open-picker'}).encode(),
        headers={'Content-Type': 'application/json', 'Cookie': f'{cookie_name}={cookie_value}'},
    )
    try:
        urllib.request.urlopen(req3)
        record(False, 'T3.1 open-picker sans connexion → 400', 'réponse inattendue 200')
    except urllib.error.HTTPError as e:
        msg = e.read().decode()
        record(e.code == 400 and 'non connecté' in msg,
               'T3.1 open-picker sans connexion → 400 propre', f'{e.code} {msg[:60]}')

    # ── T4 — carte dashboard (serveur B sans creds) : pas-à-pas CORRIGÉ ──
    page = ctx.new_page()
    page.goto(f'{BASE_B}/dashboard/media', wait_until='domcontentloaded')
    page.wait_for_selector('text=Google Photos', timeout=60000)
    page.wait_for_selector('text=Configuration requise', timeout=120000)
    page.wait_for_timeout(800)
    content = page.content()
    ok4 = ('Configuration requise' in content
           and 'Photos Picker API' in content
           and 'photospicker.mediaitems.readonly' in content
           and 'GOOGLE_CLIENT_ID' in content
           and 'photos/google/callback' in content
           and 'photospicktures' not in content
           and 'Photos Library API' not in content)
    record(ok4, 'T4.1 carte Google Photos : pas-à-pas corrigé (Picker API + bon scope)',
           '4 étapes + URI redirection + scope exact, ancien texte absent')
    shot(page, 'p1-google-photos-setup-v43')

    # ── T5 — régression : bibliothèque multimédia (serveur A) ──
    page2 = ctx.new_page()
    page2.goto(f'{BASE}/dashboard/media', wait_until='domcontentloaded')
    page2.wait_for_selector('text=Google Photos', timeout=60000)
    page2.wait_for_timeout(1000)
    content2 = page2.content()
    import base64
    PNG = base64.b64decode(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    )
    os.makedirs('/tmp/v43', exist_ok=True)
    with open('/tmp/v43/photo-famille-1.png', 'wb') as f:
        f.write(PNG)
    ok_btn = 'Ajouter des fichiers' in content2
    record(ok_btn, 'T5.1 upload bibliothèque intact (bouton présent)', 'bouton Ajouter des fichiers')
    page2.set_input_files('input[type="file"]', ['/tmp/v43/photo-famille-1.png'])
    try:
        page2.wait_for_selector('text=photo-famille-1', timeout=60000)
        record(True, 'T5.2 photo importée dans la bibliothèque (veille alimentée)', 'photo-famille-1 visible')
    except Exception as e:
        record(False, 'T5.2 photo importée dans la bibliothèque', str(e)[:80])
    shot(page2, 'p2-bibliotheque-v43')

    browser.close()

n_pass = sum(1 for r in results if r['ok'])
results.append({'id': 'TOTAL', 'ok': n_pass == len(results) - 1, 'detail': f'{n_pass}/{len(results) - 1} PASS'})
print(f"\n=== {n_pass}/{len(results) - 1} PASS ===")
with open(f'{OUT}/results.json', 'w') as f:
    json.dump(results, f, indent=1, ensure_ascii=False)
