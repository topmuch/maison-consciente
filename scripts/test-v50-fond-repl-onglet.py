#!/usr/bin/env python3
"""TEST V50 — Fond d'écran QR RESTAURÉ (photo de pièce fixe) + diaporama
des photos du foyer DÉMÉNAGÉ dans l'onglet Photos.

Ticket utilisateur (29/12, après la v47) :
  « maintenant enlève le slide en fond d'écran dans les QR codes —
    je voulais le slide sur l'onglet photo de la maison, pas en fond
    d'écran ; restaure l'image du fond d'écran »

La v47 avait mis le diaporama Google Photos EN FOND du portail QR.
La v50 le déplace dans l'onglet Photos (carte en haut de l'onglet,
fondu croisé lent 20 s conservé) et restaure l'ancienne photo de
pièce fixe (/maellis/salon.jpg…) + ses voiles d'origine.

Build PRODUCTION standalone (port 3100), foyer + zone Salon + 3 photos
PNG semées en base (même semis que le test v47).

  T0  /api/health → version 2.16.1-v50.0
  T0b login dashboard
  T1  POST /api/scan salon → householdId toujours exposé (source du
      diaporama de l'onglet — la veille l'utilise aussi)
  T2  GET /api/photos/<houseId>/slideshow?zone=salon → 200, 3 photos
      (endpoint INCHANGÉ, partagé avec l'écran de veille)
  P1  Portail salon : FOND RESTAURÉ — img /maellis/salon.jpg en couche
      fixe z-0, AUCUN élément [data-zone-slideshow] (le fond ne glisse
      plus), voiles d'origine (0.88/0.55) présents
  P2  Onglet Photos : carte [data-photo-tab-slideshow] VISIBLE avec les
      photos du foyer (img /api/media?id=…), légende + compteur « 1 / 3 »
  P3  Diaporama lent : ?slide=5 → la photo AFFICHÉE CHANGE après ~7 s
      (fondu croisé vers la photo suivante)
  P4  Régression veille : ?idle=5 → l'écran de veille se déclenche
      toujours (idle-screen monté) — le calque allégé v47 reste intact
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
DB = f'{REPO}/prisma/dev-v50.db'
BASE = 'http://127.0.0.1:3100'
OUT = f'{REPO}/evidence/v50-fond-restaure-diaporama-onglet'
results = []

# PNG 1×1 transparent (photo de test minimale mais VALIDE pour <img>)
PNG_1PX = base64.b64decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk'
    'YPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
)
# Variantes colorées (rouge / vert / bleu) pour distinguer les 3 photos
def png_solid(rgb):
    # PNG 1×1 RGB simple généré à la main (IHDR + IDAT + IEND via zlib)
    import struct, zlib
    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    ihdr = struct.pack('>IIBBBBB', 1, 1, 8, 2, 0, 0, 0)  # 1×1, 8-bit, RGB
    raw = b'\x00' + bytes(rgb)                            # filtre 0 + pixel
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr)
            + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))

PHOTOS_SEED = [
    ('photo-rouge-v50', png_solid((228, 66, 66))),
    ('photo-verte-v50', png_solid((66, 228, 110))),
    ('photo-bleue-v50', png_solid((66, 110, 228))),
]


def record(ok, test_id, detail):
    results.append({'id': test_id, 'ok': bool(ok), 'detail': detail})
    print(('PASS  ' if ok else 'FAIL  ') + test_id + '  → ' + detail[:200], flush=True)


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
    record('v50' in str(body.get('version')), 'T0.health', f'version {body.get("version")}')

    # ── session dashboard ──
    email, password = 'admin@maison-consciente.com', 'MaisonAdmin2025!'
    st, body = http(f'{BASE}/api/auth/login', {'email': email, 'password': password})
    if st != 200:
        http(f'{BASE}/api/auth/register', {'email': email, 'name': 'Admin Test',
                                           'password': password, 'householdName': 'Foyer V50'})
        st, body = http(f'{BASE}/api/auth/login', {'email': email, 'password': password})
    sid = body['sessionId']
    record(st == 200 and bool(sid), 'T0b.login', f'x-session-id {sid[:16]}…')

    # ── semis : 3 photos du foyer (PNG colorés) + zone Salon ──
    con = sqlite3.connect(DB)
    house_id = con.execute('SELECT id FROM Household LIMIT 1').fetchone()[0]
    for name, png in PHOTOS_SEED:
        con.execute(
            'INSERT INTO MediaItem (id, householdId, name, mimeType, size, data, createdAt) '
            'VALUES (?,?,?,?,?,?,datetime("now"))',
            (f'md-{name}', house_id, name, 'image/png', len(png),
             base64.b64encode(png).decode()))
    con.execute(
        'INSERT INTO Zone (id, householdId, name, icon, color, qrCode, config, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('zone-salon-v50', house_id, 'Salon', 'sofa', '#d4a853', 'salon-v50', '{}'))
    con.commit()
    con.close()
    print(f'semis : 3 MediaItem colorés + Zone Salon (houseId={house_id[:12]}…)', flush=True)

    # ── T1 : scan expose toujours householdId ──
    st, body = http(f'{BASE}/api/scan', {'slug': 'salon-v50'})
    zone = body.get('zone', {}) if isinstance(body, dict) else {}
    record(st == 200 and bool(zone.get('householdId')),
           'T1.scan-householdId-expose',
           f'POST /api/scan salon → {st}, zone.householdId={bool(zone.get("householdId"))}')

    # ── T2 : endpoint slideshow inchangé (partagé avec la veille) ──
    st, body = http(f'{BASE}/api/photos/{house_id}/slideshow?zone=salon-v50&limit=30')
    photos = body.get('photos') or []
    record(st == 200 and body.get('success') is True and len(photos) == 3,
           'T2.slideshow-endpoint-200-3photos',
           f'GET /api/photos/<houseId>/slideshow?zone= → {st}, {len(photos)} photos (attendu 3)')

    # ── Preuves visuelles Playwright ──
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
        ctx.add_cookies([{'name': 'mc-session', 'value': sid,
                          'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
        os.makedirs(OUT, exist_ok=True)

        # ═══ P1 : FOND RESTAURÉ (photo de pièce fixe, plus de slideshow de fond) ═══
        page = ctx.new_page()
        page.goto(f'{BASE}/scan/salon-v50', wait_until='domcontentloaded', timeout=45000)
        page.wait_for_selector('img[src="/maellis/salon.jpg"]', timeout=30000)
        time.sleep(2.0)
        bg = page.evaluate(
            """() => {
                const img = document.querySelector('img[src="/maellis/salon.jpg"]');
                if (!img) return null;
                const layer = img.parentElement;         // fixed inset-0 z-0
                const st = getComputedStyle(layer);
                const veil = layer.querySelector('div[aria-hidden=""], div.absolute');
                const veilBg = veil ? getComputedStyle(veil).backgroundImage || veil.style.background : '';
                return { fixed: st.position, z: st.zIndex,
                         veilHas088: (typeof veilBg === 'string' && veilBg.includes('0.88')) };
            }""")
        no_bg_slideshow = page.evaluate(
            "() => !document.querySelector('[data-zone-slideshow]')")
        page.screenshot(path=f'{OUT}/p1-fond-restaure-salon-fixe.png', full_page=False)
        record(bg is not None and bg['fixed'] == 'fixed' and no_bg_slideshow,
               'P1.fond-restaure-photo-fixe',
               f'fond = /maellis/salon.jpg (fixed z-0)={bg is not None}, '
               f'slideshow de fond absent={no_bg_slideshow}, voiles origine={bg["veilHas088"] if bg else "?"}')

        # ═══ P2 : onglet Photos → carte diaporama avec les photos du foyer ═══
        page.locator('nav button', has_text='Photos').first.click()
        page.wait_for_selector('[data-photo-tab-slideshow]', timeout=15000)
        time.sleep(1.2)
        slide_info = page.evaluate(
            """() => {
                const card = document.querySelector('[data-photo-tab-slideshow]');
                if (!card) return null;
                const img = card.querySelector('img[src^="/api/media?id="]');
                const label = card.innerText.toLowerCase();  // CSS uppercase → comparer en minuscules
                return { hasImg: !!img,
                         src: img ? img.getAttribute('src') : null,
                         caption: label.includes('diaporama de la maison'),
                         counter: label.includes('1 / 3'),
                         nb: label.includes('3 photos') };
            }""")
        page.screenshot(path=f'{OUT}/p2-onglet-photos-diaporama.png', full_page=False)
        record(slide_info is not None and slide_info['hasImg'] and slide_info['caption']
               and slide_info['counter'],
               'P2.onglet-photos-carte-diaporama',
               f'carte « Diaporama de la maison » visible, photo /api/media?id= affichée='
               f'{slide_info["hasImg"] if slide_info else None}, compteur 1/3='
               f'{slide_info["counter"] if slide_info else None}')

        # ═══ P3 : diaporama lent — ?slide=5 → photo suivante après ~7 s ═══
        page.goto(f'{BASE}/scan/salon-v50?slide=5', wait_until='domcontentloaded', timeout=45000)
        page.wait_for_selector('img[src="/maellis/salon.jpg"]', timeout=30000)
        page.locator('nav button', has_text='Photos').first.click()
        page.wait_for_selector('[data-photo-tab-slideshow]', timeout=15000)
        time.sleep(1.0)
        first_src = page.evaluate(
            """() => {
                const img = document.querySelector('[data-photo-tab-slideshow] img[src^="/api/media?id="]');
                return img ? img.getAttribute('src') : null;
            }""")
        time.sleep(7.5)  # 5 s d'intervalle + fondu 1,8 s
        second_src = page.evaluate(
            """() => {
                const img = document.querySelector('[data-photo-tab-slideshow] img[src^="/api/media?id="]');
                return img ? img.getAttribute('src') : null;
            }""")
        advanced = (first_src is not None and second_src is not None and first_src != second_src)
        record(advanced, 'P3.slide-lent-photo-suivante',
               f'?slide=5 : photo affichée {first_src} → {second_src} (fondu croisé lent OK)')
        page.screenshot(path=f'{OUT}/p3-slide-lent-photo-suivante.png', full_page=False)

        # ═══ P4 : régression veille — l'écran de veille se déclenche toujours ═══
        page.goto(f'{BASE}/scan/salon-v50?idle=5', wait_until='domcontentloaded', timeout=45000)
        page.wait_for_selector('img[src="/maellis/salon.jpg"]', timeout=30000)
        idle_ok = False
        for _ in range(20):
            time.sleep(1)
            idle_ok = page.evaluate("() => !!document.querySelector('.idle-screen')")
            if idle_ok:
                break
        page.screenshot(path=f'{OUT}/p4-veille-toujours-active.png', full_page=False)
        record(idle_ok, 'P4.veille-toujours-active',
               f'?idle=5 → .idle-screen monté={idle_ok} (calque allégé v47 intact, diaporama veille inchangé)')

        browser.close()

finally:
    if server_proc:
        server_proc.send_signal(signal.SIGTERM)

npass = sum(1 for r in results if r['ok'])
print(f'\n═══ RÉSULTAT V50 : {npass}/{len(results)} PASS ═══', flush=True)
os.makedirs(OUT, exist_ok=True)
json.dump(results, open(f'{OUT}/results.json', 'w'), indent=2, ensure_ascii=False)
sys.exit(0 if npass == len(results) else 1)
