#!/usr/bin/env python3
"""TEST V47 — Calque de veille + slideshow lent Google Photos sur les
pages QR (salon / chambre).

Deux demandes utilisateur (29/12) :
  1. « l'écran de veille est trop claire, il faut mettre un calque
     pour faire apparaître les images » → v47 allège le voile
     (0.85 → 0.52/0.30) + halo de lisibilité derrière l'horloge.
  2. « on peut pas utiliser Google Photos sur le QR salon et chambre
     pour afficher les photos en slide lent ? actuellement les photos
     sont affichées sur les QR codes mais fixes » → v47 : les VRAIES
     photos du foyer défilent en fondu croisé lent (20 s, ?slide=…)
     sur le portail QR, repli = photo de pièce fixe.

Build PRODUCTION standalone (port 3100), photos semées directement
en base (PNG base64 dans MediaItem.data).

  T1  POST /api/scan → householdId exposé + mediaLibrary photos
  T2  GET /api/photos/<houseId>/slideshow?zone=… → 200, 3 photos
  T3  Garde-fous : sans ?zone → 401 ; mauvaise zone → 403
  T4  GET /api/media?id=… → 200, bytes PNG intacts
  P1  Portail /scan/salon-v47 : couche slideshow avec la photo du
      foyer (/api/media?id=…), PAS la photo de pièce fixe
  P2  Slide lent : après ?slide=5 s + fondu → photo SUIVANTE
      différente (le fond défile)
  P3  Veille ?idle=5 : fond = photo du foyer (pas Unsplash défaut)
  P4  Calque v47 : voile allégé (0.52) + halo derrière l'horloge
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

REPO = '/home/z/my-project/work/maison-consciente'
DB = f'{REPO}/prisma/dev-v47.db'
BASE = 'http://127.0.0.1:3100'
OUT = f'{REPO}/evidence/v47-calque-slideshow'
results = []

EXPECTED_PNG = base64.b64decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
)

PHOTOS_SEED = ['photo-famille-salon.png', 'photo-famille-chambre.png', 'photo-famille-plage.png']


def record(ok, test_id, detail):
    results.append({'id': test_id, 'ok': bool(ok), 'detail': detail})
    print(('PASS  ' if ok else 'FAIL  ') + test_id + '  → ' + detail[:170], flush=True)


def http(url, payload=None, session=None, method=None):
    hdrs = {'Content-Type': 'application/json'}
    if session:
        hdrs['x-session-id'] = session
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


server_proc = None
try:
    # ── 0. Base + serveur standalone ──
    print('── Préparation (db + serveur) ──', flush=True)
    # standalone imbriqué : assets statiques + public à copier (idempotent)
    nested = f'{REPO}/.next/standalone/work/maison-consciente'
    subprocess.run(['cp', '-r', f'{REPO}/.next/static', f'{nested}/.next/'], check=True)
    subprocess.run(['cp', '-r', f'{REPO}/public', f'{nested}/'], check=True)
    if os.path.exists(DB):
        os.remove(DB)
    env = dict(os.environ, DATABASE_URL=f'file:{DB}')
    subprocess.run(['npx', 'prisma', 'db', 'push', '--skip-generate'], cwd=REPO,
                   env=env, capture_output=True, timeout=120, check=True)

    server_proc = subprocess.Popen(
        ['node', f'{REPO}/.next/standalone/work/maison-consciente/server.js'],
        env=dict(os.environ, DATABASE_URL=f'file:{DB}', PORT='3100',
                 HOSTNAME='127.0.0.1', NODE_ENV='production'),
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
    record('v47' in str(body.get('version')), 'T0.health', f'version {body.get("version")}')

    # ── session dashboard ──
    email, password = 'admin@maison-consciente.com', 'MaisonAdmin2025!'
    st, body = http(f'{BASE}/api/auth/login', {'email': email, 'password': password})
    if st != 200:
        http(f'{BASE}/api/auth/register', {'email': email, 'name': 'Admin Test',
                                           'password': password, 'householdName': 'Foyer V47'})
        st, body = http(f'{BASE}/api/auth/login', {'email': email, 'password': password})
    sid = body['sessionId']
    record(st == 200 and bool(sid), 'T0.login', f'x-session-id {sid[:16]}…')

    # ── semis : 3 photos du foyer + zone Salon ──
    con = sqlite3.connect(DB)
    house_id = con.execute('SELECT id FROM Household LIMIT 1').fetchone()[0]
    b64 = base64.b64encode(EXPECTED_PNG).decode()
    for name in PHOTOS_SEED:
        con.execute(
            'INSERT INTO MediaItem (id, householdId, name, mimeType, size, data, createdAt) '
            'VALUES (?,?,?,?,?,?,datetime("now"))',
            (f'md-{name}', house_id, name, 'image/png', len(EXPECTED_PNG), b64))
    con.execute(
        'INSERT INTO Zone (id, householdId, name, icon, color, qrCode, config, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('zone-salon-v47', house_id, 'Salon', 'sofa', '#d4a853', 'salon-v47', '{}'))
    # second foyer + zone étrangère (test du garde 403 inter-foyers)
    con.execute(
        'INSERT INTO Household (id, name, maisonCode, createdAt, updatedAt) '
        'VALUES (?,?,?,datetime("now"),datetime("now"))',
        ('house-etranger-v47', 'Foyer Étranger', 'ETR47'))
    con.execute(
        'INSERT INTO Zone (id, householdId, name, icon, color, qrCode, config, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('zone-etranger-v47', 'house-etranger-v47', 'Salon étranger', 'sofa', '#d4a853', 'salon-etranger-v47', '{}'))
    con.commit()
    con.close()
    print(f'semis : 3 MediaItem + Zone Salon + foyer étranger (houseId={house_id[:12]}…)', flush=True)

    # ── T1 : scan expose householdId + photos ──
    st, body = http(f'{BASE}/api/scan', {'slug': 'salon-v47'})
    zone = body.get('zone', {}) if isinstance(body, dict) else {}
    media_lib = body.get('mediaLibrary') or []
    record(st == 200 and zone.get('householdId') == house_id and len(media_lib) == 3,
           'T1.scan-householdid-medialibrary',
           f'zone.householdId exposé={zone.get("householdId") == house_id}, '
           f'mediaLibrary={len(media_lib)} photos')

    # ── T2 : endpoint slideshow (la source du veille + portail QR) ──
    st, body = http(f'{BASE}/api/photos/{house_id}/slideshow?zone=salon-v47')
    photos = body.get('photos') if isinstance(body, dict) else None
    urls_ok = bool(photos) and all(
        p.get('url', '').startswith('/api/media?id=md-photo-famille-') for p in photos)
    record(st == 200 and body.get('success') and len(photos or []) == 3 and urls_ok,
           'T2.slideshow-api-3-photos',
           f'GET slideshow → {st}, {len(photos or [])} photos, urls /api/media?id=… valides')

    # ── T3 : garde-fous du portail (token-est-le-portail) ──
    st_no_zone, _ = http(f'{BASE}/api/photos/{house_id}/slideshow')
    st_bad_zone, _ = http(f'{BASE}/api/photos/{house_id}/slideshow?zone=cuisine-inconnue-v47')
    st_foreign, _ = http(f'{BASE}/api/photos/{house_id}/slideshow?zone=salon-etranger-v47')
    record(st_no_zone == 401 and st_bad_zone == 401 and st_foreign == 403,
           'T3.gardes-zone',
           f'sans ?zone → {st_no_zone} (401), zone inconnue → {st_bad_zone} (401), '
           f'zone d\'un AUTRE foyer → {st_foreign} (403 attendu)')

    # ── T4 : les bytes servies par /api/media ──
    st, body = http(f'{BASE}/api/media?id=md-photo-famille-salon.png')
    record(st == 200 and isinstance(body, bytes) and body == EXPECTED_PNG,
           'T4.api-media-bytes', f'GET /api/media?id=… → {st}, PNG identique au semis')

    # ── Preuves visuelles Playwright ──
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
        ctx.add_cookies([{'name': 'mc-session', 'value': sid,
                          'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
        page = ctx.new_page()
        os.makedirs(OUT, exist_ok=True)

        # P1 : fond du portail = photo du foyer
        # (networkidle inatteignable : le portail garde un flux SSE ouvert)
        page.goto(f'{BASE}/scan/salon-v47?slide=5', wait_until='domcontentloaded', timeout=45000)
        page.wait_for_selector('[data-zone-slideshow]', timeout=30000)
        time.sleep(2.5)
        first_bg = page.evaluate(
            """() => {
                const root = document.querySelector('[data-zone-slideshow]');
                if (!root) return null;
                const layers = root.querySelectorAll('.zone-slideshow-photo');
                return layers.length ? layers[layers.length - 1].style.backgroundImage : null;
            }""")
        bg_ok = bool(first_bg) and '/api/media?id=md-photo-famille-' in (first_bg or '')
        record(bg_ok, 'P1.portail-fond-photo-foyer',
               f'couche slideshow = {str(first_bg)[:110]} (pas la photo de pièce fixe)')
        page.screenshot(path=f'{OUT}/p1-portail-salon-slideshow.png', full_page=True)

        # P2 : slide lent — après 5 s + fondu, une AUTRE photo apparaît
        time.sleep(8.0)
        second_bg = page.evaluate(
            """() => {
                const root = document.querySelector('[data-zone-slideshow]');
                if (!root) return null;
                const layers = root.querySelectorAll('.zone-slideshow-photo');
                return layers.length ? layers[layers.length - 1].style.backgroundImage : null;
            }""")
        changed = bool(second_bg) and second_bg != first_bg and '/api/media?id=md-' in second_bg
        record(changed, 'P2.slide-lent-avance',
               f'fond changé après ~7 s : {str(second_bg)[:110]}')

        # P3 + P4 : veille — photo du foyer + calque allégé + halo horloge
        page.evaluate("window.localStorage.setItem('mc-night-mode-override', 'day')")
        page.goto(f'{BASE}/scan/salon-v47?idle=5', wait_until='domcontentloaded', timeout=45000)
        page.wait_for_selector('.idle-screen', timeout=30000)
        time.sleep(3.0)
        idle_bg = page.evaluate(
            """() => {
                const el = document.querySelector('.idle-bg-photo');
                return el ? getComputedStyle(el).backgroundImage : null;
            }""")
        idle_ok = bool(idle_bg) and '/api/media?id=md-' in (idle_bg or '')
        record(idle_ok, 'P3.veille-fond-photo-foyer',
               f'.idle-bg-photo = {str(idle_bg)[:110]} (photos du foyer, pas le défaut Unsplash)')

        overlay = page.evaluate(
            """() => {
                const el = document.querySelector('.idle-bg-overlay');
                return el ? getComputedStyle(el).backgroundImage : null;
            }""")
        veil_ok = bool(overlay) and '0.52' in (overlay or '') and '0.85' not in (overlay or '')
        halo = page.evaluate(
            """() => {
                const el = document.querySelector('.idle-clock');
                if (!el) return null;
                return getComputedStyle(el, '::before').backgroundImage;
            }""")
        halo_ok = bool(halo) and 'radial-gradient' in (halo or '')
        record(veil_ok and halo_ok, 'P4.calque-allege-halo-horloge',
               f'voile={str(overlay)[:95]} ; halo horloge présent={halo_ok}')
        page.screenshot(path=f'{OUT}/p2-veille-photos-visibles.png', full_page=True)

        browser.close()

finally:
    if server_proc:
        server_proc.send_signal(signal.SIGTERM)

npass = sum(1 for r in results if r['ok'])
print(f'\n═══ RÉSULTAT V47 : {npass}/{len(results)} PASS ═══', flush=True)
os.makedirs(OUT, exist_ok=True)
json.dump(results, open(f'{OUT}/results.json', 'w'), indent=2, ensure_ascii=False)
sys.exit(0 if npass == len(results) else 1)
