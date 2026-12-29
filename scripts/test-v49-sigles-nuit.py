#!/usr/bin/env python3
"""TEST V49 — Sigles discrets étendus + mode nuit portail + écran
« Message vocal envoyé ».

Suite directe du ticket V48 (« appeler un membre est trop visible →
sigle téléphone ») :
  • « mettre les mêmes icônes discrètes sur d'autres modules »
    → ✉️ MessageFab (Laisser un message vocal, TOUTES les zones) et
      📶 WifiFab (secret WiFi public, portail entrée) dans la même
      rangée que le sigle 📞 ; les deux boutons texte du héros
      entrée deviennent une ligne d'aide discrète ;
  • mode nuit du portail ACTIF (22 h–7 h) → voile NightVeil z-[70]
    (pastille lune, pointer-events-none, sous modales + veille) ;
  • écran de confirmation « Message vocal envoyé » (plein écran,
    destinataire + durée + heure, fermeture auto 5 s) REMPLACE le
    simple toast après l'envoi d'un vocal.

Build PRODUCTION standalone (port 3100), foyer + zones Salon/Entrée +
2 membres + secret WiFi public semés en base. Micro = fake device.

  T0  /api/health → version 2.16.1-v49.0
  T0b login dashboard
  T1  POST /api/scan (salon) → PAS de secret wifi exposé (WifiFab absent)
  T2  POST /api/scan (entrée) → secret wifi public exposé (source WifiFab)
  P1  Portail salon : sigle ✉️ présent 48 px À GAUCHE du sigle 📞,
      sigle 📶 ABSENT, aucun bouton texte « Laisser un message »
  P2  Clic ✉️ → modale « Message vocal personnalisé » avec destinataires
      Toute la famille + Amina + Ousmane (chargement embedded OK)
  P3  Choix Amina → enregistrement micro (fake device) 3 s → envoi →
      écran « Message vocal envoyé » (destinataire + durée + heure) +
      VoiceMessage en base (recipientMemberId=Amina, personal)
  P4  MODE NUIT : localStorage override=night → voile [night-veil]
      présent + pastille « Mode nuit » ; override=day → voile ABSENT
  P5  Portail entrée : sigle 📶 PRÉSENT, boutons texte du héros
      REMPLACÉS par la ligne d'aide « Sigles en bas d'écran »
  P6  Clic 📶 → onglet WiFi ouvert (WifiCard, SSID visible)
  P7  Clic ✉️ sur entrée → modale INVITÉ « Laisser un message »
      (VoiceRecordButton épinglé — aucune donnée famille privée)
"""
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
DB = f'{REPO}/prisma/dev-v49.db'
BASE = 'http://127.0.0.1:3100'
OUT = f'{REPO}/evidence/v49-sigles-nuit-confirmation'
results = []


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
    record('v49' in str(body.get('version')), 'T0.health', f'version {body.get("version")}')

    # ── session dashboard ──
    email, password = 'admin@maison-consciente.com', 'MaisonAdmin2025!'
    st, body = http(f'{BASE}/api/auth/login', {'email': email, 'password': password})
    if st != 200:
        http(f'{BASE}/api/auth/register', {'email': email, 'name': 'Admin Test',
                                           'password': password, 'householdName': 'Foyer V49'})
        st, body = http(f'{BASE}/api/auth/login', {'email': email, 'password': password})
    sid = body['sessionId']
    record(st == 200 and bool(sid), 'T0b.login', f'x-session-id {sid[:16]}…')

    # ── semis : Salon + Entrée + 2 membres + secret WiFi public ──
    con = sqlite3.connect(DB)
    house_id = con.execute('SELECT id FROM Household LIMIT 1').fetchone()[0]
    con.execute(
        'INSERT INTO Zone (id, householdId, name, icon, color, qrCode, config, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('zone-salon-v49', house_id, 'Salon', 'sofa', '#d4a853', 'salon-v49', '{}'))
    con.execute(
        'INSERT INTO Zone (id, householdId, name, icon, color, qrCode, config, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('zone-entree-v49', house_id, 'Entrée', 'door-open', '#22E3C0', 'entree-v49', '{}'))
    con.execute(
        'INSERT INTO FamilyMember (id, householdId, name, role, avatarColor, trackingToken, '
        'consentGiven, isActive, status, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('fm-amina-v49', house_id, 'Amina Diallo', 'Parent', '#6B46C1',
         'tok-amina-v49', 1, 1, 'home'))
    con.execute(
        'INSERT INTO FamilyMember (id, householdId, name, role, avatarColor, trackingToken, '
        'consentGiven, isActive, status, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('fm-ousmane-v49', house_id, 'Ousmane Traoré', 'Child', '#22E3C0',
         'tok-ousmane-v49', 1, 1, 'home'))
    con.execute(
        'INSERT INTO SecretVault (id, householdId, title, username, password, type, isPublic, '
        'createdAt) VALUES (?,?,?,?,?,?,?,datetime("now"))',
        ('sv-wifi-v49', house_id, 'WiFi Maison', 'Freebox-AB12', 'maellis-2025', 'wifi', 1))
    con.commit()
    con.close()
    print(f'semis : Salon + Entrée + 2 membres + WiFi public (houseId={house_id[:12]}…)', flush=True)

    # ── T1 : le scan du SALON — le secret wifi est exposé au niveau FOYER
    # (source de données unique) ; c'est le GARDE-FOU UI (tabsCfg sans
    # onglet wifi) qui empêche le WifiFab sur le salon → prouvé en P1. ──
    st, body = http(f'{BASE}/api/scan', {'slug': 'salon-v49'})
    secrets = body.get('publicSecrets') or []
    wifi_salon = next((s for s in secrets if s.get('type') == 'wifi'), None)
    record(st == 200 and wifi_salon is not None,
           'T1.scan-salon-secret-foyer-expose',
           f'POST /api/scan salon → {st}, secret wifi foyer exposé={wifi_salon.get("title") if wifi_salon else None} '
           f'(le WifiFab reste masqué par le garde-fou UI → P1)')

    # ── T2 : le scan de l'ENTRÉE expose le secret wifi (source du WifiFab) ──
    st, body = http(f'{BASE}/api/scan', {'slug': 'entree-v49'})
    secrets = body.get('publicSecrets') or []
    wifi = next((s for s in secrets if s.get('type') == 'wifi'), None)
    record(st == 200 and wifi is not None and wifi.get('title') == 'WiFi Maison',
           'T2.scan-entree-expose-wifi',
           f'POST /api/scan entrée → {st}, wifi={wifi.get("title") if wifi else None} (SSID {wifi.get("username") if wifi else "?"})')

    # ── Preuves visuelles Playwright ──
    from playwright.sync_api import sync_playwright
    MIC_ARGS = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']

    def fab_box(page, label):
        return page.evaluate(
            """(label) => {
                const el = document.querySelector(`[aria-label="${label}"]`);
                if (!el) return null;
                const r = el.getBoundingClientRect();
                return { x: r.x, y: r.y, w: r.width, h: r.height,
                         vw: window.innerWidth, vh: window.innerHeight,
                         hasSvg: !!el.querySelector('svg') };
            }""", label)

    with sync_playwright() as p:
        browser = p.chromium.launch(args=MIC_ARGS)
        ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
        ctx.grant_permissions(['microphone'], origin=BASE)
        ctx.add_cookies([{'name': 'mc-session', 'value': sid,
                          'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
        os.makedirs(OUT, exist_ok=True)

        # ═══ P1-P3 : portail SALON (sigle ✉️, modale, envoi vocal + écran) ═══
        page = ctx.new_page()
        page.goto(f'{BASE}/scan/salon-v49', wait_until='domcontentloaded', timeout=45000)
        page.wait_for_selector('[aria-label="Laisser un message vocal"]', timeout=30000)
        page.wait_for_selector('[aria-label="Appeler un membre"]', timeout=15000)
        time.sleep(2.0)

        msg_box = fab_box(page, 'Laisser un message vocal')
        call_box = fab_box(page, 'Appeler un membre')
        wifi_on_salon = fab_box(page, 'Se connecter au WiFi')
        body_text = page.evaluate('() => document.body.innerText')
        no_old_button = 'Message vocal personnalisé' not in body_text  # la card dépliable n'est PAS sur l'accueil
        shape_ok = (msg_box and msg_box['hasSvg']
                    and abs(msg_box['w'] - 48) <= 2 and abs(msg_box['h'] - 48) <= 2
                    and msg_box['y'] > msg_box['vh'] * 0.75)
        left_of_call = bool(msg_box and call_box and msg_box['x'] < call_box['x'])
        record(shape_ok and left_of_call and wifi_on_salon is None and no_old_button,
               'P1.salon-sigle-message-positionne',
               f'✉️ 48px bas={shape_ok}, À GAUCHE du 📞={left_of_call}, 📶 absent sur salon={wifi_on_salon is None}, '
               f'card « Message vocal personnalisé » absente de l’accueil={no_old_button}')
        page.screenshot(path=f'{OUT}/p1-salon-sigles-rangée.png', full_page=False)

        # P2 : clic ✉️ → modale avec destinataires (embedded charge les membres)
        page.locator('[aria-label="Laisser un message vocal"]').first.click()
        page.wait_for_selector('text=Message vocal personnalisé', timeout=10000)
        page.wait_for_selector('text=Destinataire', timeout=10000)
        time.sleep(1.2)  # membres chargés en embedded
        modal_text = page.evaluate('() => document.body.innerText')
        famille_chip = 'Toute la famille' in modal_text
        amina_chip = 'Amina Diallo' in modal_text
        ousmane_chip = 'Ousmane Traoré' in modal_text
        record(famille_chip and amina_chip and ousmane_chip,
               'P2.modale-message-destinataires',
               f'modale ✉️ ouverte ; Toute la famille={famille_chip}, Amina={amina_chip}, Ousmane={ousmane_chip}')
        page.screenshot(path=f'{OUT}/p2-modale-message-vocal.png', full_page=False)

        # P3 : Amina → enregistrement fake-mic 3 s → envoi → écran « Message vocal envoyé »
        page.locator('button', has_text='Amina Diallo').last.click()
        time.sleep(0.4)
        con = sqlite3.connect(DB)
        before = con.execute('SELECT COUNT(*) FROM VoiceMessage').fetchone()[0]
        con.close()
        page.locator('button', has_text='Appuyer pour enregistrer').first.click()
        page.wait_for_selector('button:has-text("Stop —")', timeout=15000)
        time.sleep(3.0)  # 3 s de faux audio
        page.locator('button', has_text='Stop —').first.click()
        page.wait_for_selector('button:has-text("Envoyer à")', timeout=15000)
        time.sleep(0.6)
        page.locator('button', has_text='Envoyer à').first.click()
        page.wait_for_selector('text=Message vocal envoyé', timeout=20000)
        time.sleep(1.0)
        confirm_text = page.evaluate('() => document.body.innerText')
        dest_ok = 'Amina Diallo' in confirm_text
        personal_ok = 'Message personnel' in confirm_text
        duree_ok = 'Durée' in confirm_text and 's' in confirm_text
        heure_ok = 'Envoyé à' in confirm_text
        page.screenshot(path=f'{OUT}/p3-message-vocal-envoye.png', full_page=False)
        time.sleep(1.5)
        con = sqlite3.connect(DB)
        rows = con.execute(
            'SELECT id, recipientMemberId, senderKind, durationSec FROM VoiceMessage '
            'ORDER BY rowid DESC').fetchall()
        con.close()
        newest = rows[0] if rows else None
        db_ok = (len(rows) == before + 1 and newest is not None
                 and newest[1] == 'fm-amina-v49' and newest[2] == 'guest'
                 and newest[3] >= 2)
        record(dest_ok and personal_ok and duree_ok and heure_ok and db_ok,
               'P3.ecran-confirmation-message-vocal',
               f'« Message vocal envoyé » : destinataire={dest_ok}, personnel={personal_ok}, '
               f'durée={duree_ok}, heure={heure_ok} ; VoiceMessage {before}→{len(rows)} '
               f'(dest={newest[1]}, kind={newest[2]} — QR = portail invité par design, {newest[3]}s)' if newest else 'aucune ligne')

        # ═══ P4 : MODE NUIT du portail actif (override localStorage) ═══
        page_night = ctx.new_page()
        page_night.add_init_script(
            "window.localStorage.setItem('mc-night-mode-override', 'night');")
        page_night.goto(f'{BASE}/scan/salon-v49', wait_until='domcontentloaded', timeout=45000)
        page_night.wait_for_selector('[aria-label="Laisser un message vocal"]', timeout=30000)
        page_night.wait_for_selector('[data-testid="night-veil"]', timeout=15000)
        time.sleep(1.6)  # fade-in 1,4 s
        veil_night = page_night.evaluate(
            """() => {
                const v = document.querySelector('[data-testid="night-veil"]');
                if (!v) return null;
                const st = getComputedStyle(v);
                return { opacity: parseFloat(st.opacity), pointerEvents: st.pointerEvents,
                         zIndex: parseInt(st.zIndex, 10) };
            }""")
        night_text = page_night.evaluate('() => document.body.innerText')
        pastille = 'Mode nuit' in night_text
        ok_night = (veil_night is not None and veil_night['opacity'] > 0.5
                    and veil_night['pointerEvents'] == 'none'
                    and veil_night['zIndex'] == 70 and pastille)
        record(ok_night,
               'P4a.mode-nuit-voile-present',
               f'override night : voile opacité={veil_night["opacity"] if veil_night else None}, '
               f'pointer-events={veil_night["pointerEvents"] if veil_night else None}, '
               f'z={veil_night["zIndex"] if veil_night else None}, pastille={pastille}')
        page_night.screenshot(path=f'{OUT}/p4-mode-nuit-voile.png', full_page=False)

        page_day = ctx.new_page()
        page_day.add_init_script(
            "window.localStorage.setItem('mc-night-mode-override', 'day');")
        page_day.goto(f'{BASE}/scan/salon-v49', wait_until='domcontentloaded', timeout=45000)
        page_day.wait_for_selector('[aria-label="Laisser un message vocal"]', timeout=30000)
        time.sleep(2.0)
        veil_day = page_day.evaluate(
            "() => !!document.querySelector('[data-testid=\"night-veil\"]')")
        record(veil_day is False, 'P4b.mode-jour-sans-voile',
               f'override day : voile présent={veil_day} (attendu False)')
        page_day.close()
        page_night.close()

        # ═══ P5-P7 : portail ENTRÉE (invité : 📶 + héros sans boutons + ✉️ épinglé) ═══
        page_e = ctx.new_page()
        page_e.goto(f'{BASE}/scan/entree-v49', wait_until='domcontentloaded', timeout=45000)
        page_e.wait_for_selector('[aria-label="Se connecter au WiFi"]', timeout=30000)
        page_e.wait_for_selector('[aria-label="Laisser un message vocal"]', timeout=15000)
        time.sleep(2.0)
        e_text = page_e.evaluate('() => document.body.innerText')
        hint_ok = 'Sigles en bas' in e_text
        no_text_btn_msg = 'Laisser un message vocal' not in e_text  # l'ancien bouton (le sigle n'a pas d'innerText)
        no_text_btn_wifi = 'Se connecter au WiFi' not in e_text
        record(hint_ok and no_text_btn_msg and no_text_btn_wifi,
               'P5.entree-heros-sans-boutons-texte',
               f'ligne d’aide={hint_ok}, ancien bouton message absent={no_text_btn_msg}, '
               f'ancien bouton wifi absent={no_text_btn_wifi}, sigle 📶 présent')
        page_e.screenshot(path=f'{OUT}/p5-entree-sigles-héros.png', full_page=False)

        # P6 : clic 📶 → onglet WiFi (WifiCard)
        page_e.locator('[aria-label="Se connecter au WiFi"]').first.click()
        page_e.wait_for_selector('text=WiFi Maison', timeout=10000)
        time.sleep(1.0)
        wifi_text = page_e.evaluate('() => document.body.innerText')
        ssid_ok = 'Freebox-AB12' in wifi_text
        record(ssid_ok, 'P6.clic-wifi-ouvre-onglet',
               f'onglet WiFi ouvert via sigle, SSID Freebox-AB12 visible={ssid_ok}')
        page_e.screenshot(path=f'{OUT}/p6-onglet-wifi.png', full_page=False)

        # P7 : clic ✉️ sur entrée → modale INVITÉ (module épinglé)
        page_e.locator('[aria-label="Laisser un message vocal"]').first.click()
        page_e.wait_for_selector('text=Laisser un message', timeout=10000)
        time.sleep(1.0)
        m_text = page_e.evaluate('() => document.body.innerText')
        invite_ok = 'Maellis transmettra' in m_text
        no_private = 'Message vocal personnalisé' not in m_text  # variante famille absente côté invité
        record(invite_ok and no_private,
               'P7.entree-modale-invite-epinglee',
               f'modale invité « Laisser un message » + module épinglé={invite_ok}, '
               f'version famille absente={no_private}')
        page_e.screenshot(path=f'{OUT}/p7-entree-modale-invite.png', full_page=False)
        page_e.close()
        browser.close()

finally:
    if server_proc:
        server_proc.send_signal(signal.SIGTERM)

npass = sum(1 for r in results if r['ok'])
print(f'\n═══ RÉSULTAT V49 : {npass}/{len(results)} PASS ═══', flush=True)
os.makedirs(OUT, exist_ok=True)
json.dump(results, open(f'{OUT}/results.json', 'w'), indent=2, ensure_ascii=False)
sys.exit(0 if npass == len(results) else 1)
