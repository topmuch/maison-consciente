#!/usr/bin/env python3
"""TEST V48 — Pages QR : « Messages récents » SUPPRIMÉ + sigle téléphone
« Appeler un membre » (remplace la grande card jugée trop visible).

Tickets utilisateur (29/12) :
  « dans les QR codes supprime les messages récents »
  « je trouve appeler un membre est trop visible — l'idéal est de
    mettre un sigle de téléphone et si on clique sur le sigle il
    affiche appeler un membre ; le sigle va remplacer appeler un
    membre visible »

Build PRODUCTION standalone (port 3100), foyer + zone Salon + 2 membres
famille + 1 appel en attente semés en base.

  T0  /api/health → version 2.16.1-v48.0
  T0b login dashboard
  T1  GET /api/family/status?zoneSlug → 2 membres (source du sigle)
  T2  GET /api/calls?action=pending → 1 appel en attente (source du badge)
  P1  Portail /scan/salon-v48 : « MESSAGES RÉCENTS » ABSENT, grande card
      « APPELER UN MEMBRE » ABSENTE, sigle téléphone présent en bas-droite
      (48 px, icône Phone, badge « 1 » = appel en attente)
  P2  Clic sur le sigle → « 📞 Appeler un membre » (picker) avec les
      membres Amina + Ousmane
  P3  Choix d'Amina → modale « 🔔 APPELER AMINA » + messages rapides
  P4  Message rapide → « ENVOYER L'APPEL » → écran « Appel envoyé » +
      nouvelle InternalCall en base (status=sent)
  P5  SSE → le badge du sigle passe à « 2 » (rafraîchi par callRefresh)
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
DB = f'{REPO}/prisma/dev-v48.db'
BASE = 'http://127.0.0.1:3100'
OUT = f'{REPO}/evidence/v48-qr-sigle-telephone'
results = []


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
    record('v48' in str(body.get('version')), 'T0.health', f'version {body.get("version")}')

    # ── session dashboard ──
    email, password = 'admin@maison-consciente.com', 'MaisonAdmin2025!'
    st, body = http(f'{BASE}/api/auth/login', {'email': email, 'password': password})
    if st != 200:
        http(f'{BASE}/api/auth/register', {'email': email, 'name': 'Admin Test',
                                           'password': password, 'householdName': 'Foyer V48'})
        st, body = http(f'{BASE}/api/auth/login', {'email': email, 'password': password})
    sid = body['sessionId']
    record(st == 200 and bool(sid), 'T0b.login', f'x-session-id {sid[:16]}…')

    # ── semis : zone Salon + 2 membres famille + 1 appel en attente ──
    con = sqlite3.connect(DB)
    house_id = con.execute('SELECT id FROM Household LIMIT 1').fetchone()[0]
    con.execute(
        'INSERT INTO Zone (id, householdId, name, icon, color, qrCode, config, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('zone-salon-v48', house_id, 'Salon', 'sofa', '#d4a853', 'salon-v48', '{}'))
    con.execute(
        'INSERT INTO FamilyMember (id, householdId, name, role, avatarColor, trackingToken, '
        'consentGiven, isActive, status, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('fm-amina-v48', house_id, 'Amina Diallo', 'Parent', '#6B46C1',
         'tok-amina-v48', 1, 1, 'home'))
    con.execute(
        'INSERT INTO FamilyMember (id, householdId, name, role, avatarColor, trackingToken, '
        'consentGiven, isActive, status, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('fm-ousmane-v48', house_id, 'Ousmane Traoré', 'Child', '#22E3C0',
         'tok-ousmane-v48', 1, 1, 'home'))
    con.execute(
        'INSERT INTO InternalCall (id, householdId, fromName, fromRoomLabel, toMemberId, toName, '
        'toRoomLabel, kind, text, urgent, status, createdAt) '
        'VALUES (?,?,?,?,?,?,?,?,?,?,?,datetime("now","-2 hours"))',
        ('call-seed-v48', house_id, 'Moussa (QR Chambre)', 'Chambre', 'fm-amina-v48',
         'Amina Diallo', 'Chambre', 'quick', 'Le repas est prêt !', 0, 'sent'))
    con.commit()
    con.close()
    print(f'semis : Zone Salon + 2 membres + 1 appel en attente (houseId={house_id[:12]}…)', flush=True)

    # ── T1 : la source de données du sigle (membres) ──
    st, body = http(f'{BASE}/api/family/status?zoneSlug=salon-v48')
    members = body.get('members') or []
    names = sorted(m.get('name', '') for m in members)
    record(st == 200 and len(members) == 2 and names == ['Amina Diallo', 'Ousmane Traoré'],
           'T1.family-status-membres',
           f'GET family/status → {st}, {len(members)} membres {names}')

    # ── T2 : la source du badge (appels en attente) ──
    st, body = http(f'{BASE}/api/calls?zoneSlug=salon-v48&action=pending')
    calls = body.get('calls') or []
    record(st == 200 and len(calls) == 1 and calls[0]['id'] == 'call-seed-v48',
           'T2.pending-badge-source',
           f'GET calls pending → {st}, {len(calls)} appel en attente (« {calls[0]["text"] if calls else "?"} »)')

    # ── Preuves visuelles Playwright ──
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
        ctx.add_cookies([{'name': 'mc-session', 'value': sid,
                          'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
        page = ctx.new_page()
        os.makedirs(OUT, exist_ok=True)

        # P1 : accueil du portail — cards retirées + sigle présent
        page.goto(f'{BASE}/scan/salon-v48', wait_until='domcontentloaded', timeout=45000)
        page.wait_for_selector('[aria-label="Appeler un membre"]', timeout=30000)
        time.sleep(2.5)
        body_text = page.evaluate('() => document.body.innerText')
        no_history = 'MESSAGES RÉCENTS' not in body_text
        no_card = 'APPELER UN MEMBRE' not in body_text
        fab_box = page.evaluate(
            """() => {
                const el = document.querySelector('[aria-label="Appeler un membre"]');
                if (!el) return null;
                const r = el.getBoundingClientRect();
                return { x: r.x, y: r.y, w: r.width, h: r.height,
                         vw: window.innerWidth, vh: window.innerHeight,
                         hasSvg: !!el.querySelector('svg') };
            }""")
        fab_ok = (fab_box and fab_box['hasSvg']
                  and abs(fab_box['w'] - 48) <= 2 and abs(fab_box['h'] - 48) <= 2
                  and fab_box['x'] > fab_box['vw'] * 0.75
                  and fab_box['y'] > fab_box['vh'] * 0.75)
        badge = page.evaluate(
            """() => {
                const el = document.querySelector('[aria-label="Appeler un membre"]');
                if (!el) return null;
                const wrap = el.parentElement;
                const b = wrap ? wrap.querySelector('span.absolute') : null;
                return b ? b.textContent.trim() : null;
            }""")
        record(no_history and no_card and fab_ok and badge == '1',
               'P1.cards-retirees-sigle-present',
               f'MESSAGES RÉCENTS absent={no_history}, grande card absente={no_card}, '
               f'sigle 48px bas-droite={fab_ok}, badge appels en attente={badge}')
        page.screenshot(path=f'{OUT}/p1-accueil-sigle-telephone.png', full_page=False)

        # P2 : clic sur le sigle → « Appeler un membre » (picker)
        page.locator('[aria-label="Appeler un membre"]').first.click()
        page.wait_for_selector('text=📞 Appeler un membre', timeout=10000)
        time.sleep(1.0)
        picker_text = page.evaluate('() => document.body.innerText')
        amina_visible = 'Amina Diallo' in picker_text
        ousmane_visible = 'Ousmane Traoré' in picker_text
        record(amina_visible and ousmane_visible,
               'P2.clic-sigle-ouvre-appeler-un-membre',
               f'picker « 📞 Appeler un membre » ouvert, Amina visible={amina_visible}, '
               f'Ousmane visible={ousmane_visible}')
        page.screenshot(path=f'{OUT}/p2-picker-appeler-un-membre.png', full_page=False)

        # P3 : choix d'Amina → modale d'envoi
        page.locator('button', has_text='Amina Diallo').last.click()
        page.wait_for_selector('text=APPELER AMINA DIALLO', timeout=10000)
        time.sleep(1.0)
        modal_text = page.evaluate('() => document.body.innerText')
        quick_msgs = 'MESSAGES RAPIDES' in modal_text
        record(quick_msgs, 'P3.modale-appeler-amina',
               f'modale « 🔔 APPELER AMINA DIALLO » ouverte, messages rapides={quick_msgs}')
        page.screenshot(path=f'{OUT}/p3-modale-envoi-amina.png', full_page=False)

        # P4 : message rapide → envoi → écran de confirmation + trace en base
        con = sqlite3.connect(DB)
        before = con.execute('SELECT COUNT(*) FROM InternalCall').fetchone()[0]
        con.close()
        page.locator('button', has_text="Le dîner est prêt").first.click()
        time.sleep(0.5)
        page.locator('button', has_text="ENVOYER L'APPEL").first.click()
        page.wait_for_selector('text=Appel envoyé', timeout=15000)
        page.screenshot(path=f'{OUT}/p4-confirmation-appel-envoye.png', full_page=False)
        time.sleep(1.0)
        con = sqlite3.connect(DB)
        rows = con.execute(
            "SELECT id, fromRoomLabel, toName, kind, status FROM InternalCall "
            "ORDER BY rowid DESC").fetchall()
        con.close()
        after = len(rows)
        newest = rows[0] if rows else None
        # NB : la tablette du test elle-même accuse réception (status peut
        # passer à « delivered » via le polling des appels en attente).
        db_ok = (after == before + 1 and newest is not None
                 and newest[2] == 'Amina Diallo' and newest[4] in ('sent', 'delivered')
                 and newest[1] == 'Salon')
        record(db_ok, 'P4.envoi-confirmation-trace-base',
               f'« Appel envoyé » affiché ; InternalCall {before}→{after} ; '
               f'dernière=({newest[1]}, {newest[2]}, {newest[4]})' if newest else 'aucune ligne')

        # P5 : SSE → le badge du sigle se rafraîchit (1 → 2)
        badge2 = badge
        for _ in range(16):
            time.sleep(0.5)
            badge2 = page.evaluate(
                """() => {
                    const el = document.querySelector('[aria-label="Appeler un membre"]');
                    if (!el) return null;
                    const wrap = el.parentElement;
                    const b = wrap ? wrap.querySelector('span.absolute') : null;
                    return b ? b.textContent.trim() : null;
                }""")
            if badge2 == '2':
                break
        record(badge2 == '2', 'P5.badge-sse-rafraichi',
               f'badge du sigle après envoi = {badge2} (attendu 2, via SSE callRefresh)')

        browser.close()

finally:
    if server_proc:
        server_proc.send_signal(signal.SIGTERM)

npass = sum(1 for r in results if r['ok'])
print(f'\n═══ RÉSULTAT V48 : {npass}/{len(results)} PASS ═══', flush=True)
os.makedirs(OUT, exist_ok=True)
json.dump(results, open(f'{OUT}/results.json', 'w'), indent=2, ensure_ascii=False)
sys.exit(0 if npass == len(results) else 1)
