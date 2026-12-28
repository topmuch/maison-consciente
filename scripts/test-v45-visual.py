#!/usr/bin/env python3
"""PREUVE VISUELLE V45 — bannière rouge « Activer la Photos Picker API »
dans la carte /dashboard/media quand Google renvoie SERVICE_DISABLED,
et son effacement + sélection fonctionnelle une fois l'API activée.

Exécute sur le serveur standalone 3100 + stub 9902 (API désactivée).
Sortie : evidence/v45-picker-api-active/p1-banniere.png, p2-active.png
"""
import json
import os
import re
import signal
import sqlite3
import subprocess
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright

REPO = '/home/z/my-project/work/maison-consciente'
DB = f'{REPO}/prisma/dev-v45.db'
BASE = 'http://127.0.0.1:3100'
STUB = 'http://127.0.0.1:9902'
OUT = f'{REPO}/evidence/v45-picker-api-active'
results = []


def record(ok, test_id, detail):
    results.append({'id': test_id, 'ok': bool(ok), 'detail': detail})
    print(('PASS  ' if ok else 'FAIL  ') + test_id + '  → ' + detail[:160], flush=True)


def control(mode):
    urllib.request.urlopen(f'{STUB}/control?picker={mode}')


# serveurs (db déjà créée et semée par test-v45-api-disabled.py ? on refait tout ici)
if not os.path.exists(DB):
    env = dict(os.environ, DATABASE_URL=f'file:{DB}')
    subprocess.run(['npx', 'prisma', 'db', 'push', '--skip-generate'], cwd=REPO,
                   env=env, capture_output=True, timeout=120, check=True)

stub_proc = subprocess.Popen([sys.executable, f'{REPO}/scripts/stub-google-api-disabled-v45.py'],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
        if urllib.request.urlopen(f'{BASE}/api/health', timeout=5).status == 200:
            up = True
            break
    except OSError:
        continue
assert up, 'serveur jamais prêt'

try:
    # foyer + session (login d'abord — le foyer de test existe peut-être déjà)
    def post_json(url, payload):
        req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                     headers={'Content-Type': 'application/json'})
        try:
            return json.loads(urllib.request.urlopen(req).read())
        except urllib.error.HTTPError as e:
            return json.loads(e.read())

    login = post_json(f'{BASE}/api/auth/login',
                      {'email': 'admin@maison-consciente.com', 'password': 'MaisonAdmin2025!'})
    if not login.get('sessionId'):
        post_json(f'{BASE}/api/auth/register',
                  {'email': 'admin@maison-consciente.com', 'name': 'Admin Test',
                   'password': 'MaisonAdmin2025!', 'householdName': 'Foyer Test V45'})
        login = post_json(f'{BASE}/api/auth/login',
                          {'email': 'admin@maison-consciente.com', 'password': 'MaisonAdmin2025!'})
    sid = login['sessionId']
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

    control('disabled')  # API désactivée — état du ticket utilisateur

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
        ctx.add_cookies([{'name': 'mc-session', 'value': sid,
                          'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
        page = ctx.new_page()

        page.goto(f'{BASE}/dashboard/media', wait_until='networkidle', timeout=30000)
        page.get_by_role('button', name='Choisir des photos').click()
        time.sleep(2.5)

        # ── P1 : bannière rouge avec le lien d'activation ──
        banner = page.locator('text=Photos Picker API non activée').first
        banner_ok = banner.is_visible()
        link = page.locator('a:has-text("Activer la Photos Picker API")').first
        link_ok = link.is_visible()
        href = link.get_attribute('href') if link_ok else ''
        record(banner_ok and link_ok and '71775542534' in (href or ''),
               'P1.banniere-rouge-lien-direct',
               f'bannière visible={banner_ok}, bouton visible={link_ok}, href={str(href)[:95]}')
        page.screenshot(path=f'{OUT}/p1-banniere-api-non-activee.png', full_page=True)

        # ── P2 : API activée → bannière effacée + session créée ──
        control('normal')
        page.get_by_role('button', name='Choisir des photos').click()
        time.sleep(2.5)
        banner_gone = not banner.is_visible()
        toast_ok = page.locator("text=Sélectionnez vos photos").first.is_visible()
        record(banner_gone and toast_ok, 'P2.api-activee-selection-fonctionnelle',
               f'bannière effacée={banner_gone}, toast sélection={toast_ok} '
               f'(aucune reconnexion demandée)')
        page.screenshot(path=f'{OUT}/p2-api-activee-selection-ok.png', full_page=True)

        browser.close()
finally:
    for proc in (server_proc, stub_proc):
        proc.send_signal(signal.SIGTERM)

npass = sum(1 for r in results if r['ok'])
print(f'\n═══ PREUVE VISUELLE V45 : {npass}/{len(results)} PASS ═══', flush=True)
json.dump(results, open(f'{OUT}/results-visual.json', 'w'), indent=2, ensure_ascii=False)
sys.exit(0 if npass == len(results) else 1)
