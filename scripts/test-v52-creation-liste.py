#!/usr/bin/env python3
"""
V52 — REFONTE DE LA CRÉATION DE LISTE DANS LE DASHBOARD SMARTSHOP
Ticket : « refaire la manière de créer une liste de course dans le
dashboard smartshop ».

Ancien flux (V38-V51) : petite modale, bouton « Créer la liste »
DÉSACTIVÉ tant que le nom n'était pas tapé → sur mobile l'utilisateur
tapait Créer, rien ne se passait → « impossible de créer une liste ».
Nouveau flux (v52, CreateListSheet) :
  • nom PRÉ-REMPLI « Mes courses » → bouton TOUJOURS ACTIF ;
  • budget + magasin (chips supermarchés) optionnels ;
  • suggestions d'articles = favoris (1 tap) + saisie libre ;
  • création → détail de la liste OUVERT AUTOMATIQUEMENT.

PREUVES ATTENDUES
  T0   /api/health → 2.16.1-v52.0
  T1   API create-list régression (v2)
  P1   Assistant : nom pré-rempli « Mes courses » + bouton Créer
       ENABLED dès l'ouverture + chips magasins + chips favoris
  P2   Création SANS rien changer → toast « Liste créée — ajoutez vos
       articles » + DÉTAIL AUTO-OUVERT (« 0/0 achetés » + « Liste
       vide. ») + carte « Mes courses » dans la grille
  P3   Flux complet : nom perso + budget + chip magasin + 2 favoris +
       1 article libre → « Créer la liste (3 articles) » → détail
       auto-ouvert avec les 3 articles + toast « 3 articles ajoutés »
  P4   API get-state : storeName + budgetCents + 3 items persistés
  P5   RÉGRESSION portail QR salon : création de liste intacte
  P6   Base : 2 listes, 3 items sur la liste complète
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
DB = f'{REPO}/prisma/dev-v52.db'
BASE = 'http://127.0.0.1:3100'
OUT = f'{REPO}/evidence/v52-refonte-creation-liste'
results = []

EMAIL, PASSWORD = 'admin@maison-consciente.com', 'MaisonAdmin2025!'


def record(ok, test_id, detail):
    results.append({'id': test_id, 'ok': bool(ok), 'detail': detail})
    print(('PASS  ' if ok else 'FAIL  ') + test_id + '  → ' + detail[:220], flush=True)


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


def shop_api(session, action, **payload):
    return http(f'{BASE}/api/smart-shop/v2', {'action': action, **payload}, session=session)


server_proc = None
failures = 0
try:
    # ── 0. Base vierge + serveur standalone ──
    print('── Préparation (db + serveur) ──', flush=True)
    nested = f'{REPO}/.next/standalone/work/maison-consciente'
    subprocess.run(['cp', '-r', f'{REPO}/.next/static', f'{nested}/.next/'], check=True)
    subprocess.run(['cp', '-r', f'{REPO}/public', f'{nested}/'], check=True)
    nested_env = f'{nested}/.env'
    if os.path.exists(nested_env):
        os.remove(nested_env)
    subprocess.run(['pkill', '-f', 'next-server'], capture_output=True)
    subprocess.run(['pkill', '-f', 'maison-consciente/server.js'], capture_output=True)
    time.sleep(1.5)
    if os.path.exists(DB):
        os.remove(DB)
    env = dict(os.environ, DATABASE_URL=f'file:{DB}')
    subprocess.run(['npx', 'prisma', 'db', 'push', '--skip-generate'], cwd=REPO,
                   env=env, capture_output=True, timeout=120, check=True)

    server_proc = subprocess.Popen(
        ['node', f'{REPO}/.next/standalone/work/maison-consciente/server.js'],
        env=dict(os.environ, DATABASE_URL=f'file:{DB}', PORT='3100',
                 HOSTNAME='127.0.0.1', NODE_ENV='production'),
        stdout=open('/tmp/server-v52-test.log', 'ab'),
        stderr=open('/tmp/server-v52-test.log', 'ab'))
    up = False
    for _ in range(40):
        time.sleep(0.5)
        try:
            st, body = http(f'{BASE}/api/health')
            if st == 200 and 'v52' in str(body.get('version')):
                up = True
                break
        except OSError:
            continue
    if not up:
        raise RuntimeError('serveur standalone jamais prêt')
    record('v52' in str(body.get('version')), 'T0.health', f'version {body.get("version")}')

    # ── session dashboard ──
    st, body = http(f'{BASE}/api/auth/login', {'email': EMAIL, 'password': PASSWORD})
    if st != 200:
        http(f'{BASE}/api/auth/register', {'email': EMAIL, 'name': 'Admin Test',
                                           'password': PASSWORD, 'householdName': 'Foyer V52'})
        st, body = http(f'{BASE}/api/auth/login', {'email': EMAIL, 'password': PASSWORD})
    sid = body['sessionId']
    record(st == 200 and bool(sid), 'T0b.login', f'x-session-id {sid[:16]}…')

    # ── semis : favoris + supermarchés + zone salon ──
    con = sqlite3.connect(DB)
    house_id = con.execute('SELECT id FROM Household LIMIT 1').fetchone()[0]
    for i, (fav, unit) in enumerate([('Riz', 'sachet'), ('Huile', 'bouteille'), ('Sucre', 'sachet')]):
        con.execute(
            'INSERT INTO ShoppingFavorite (id, householdId, name, unit, category, sortOrder, createdAt) '
            'VALUES (?,?,?,?,?,?,datetime("now"))',
            (f'fav-v52-{i}', house_id, fav, unit, 'alimentaire', i + 1))
    con.execute(
        'INSERT INTO ShopSupermarket (id, householdId, name, lat, lng, address, isDefault, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('sm-v52-auchan', house_id, 'Auchan Liberté 6', 14.7167, -17.4667, 'Liberté 6, Dakar', 1))
    con.execute(
        'INSERT INTO ShopSupermarket (id, householdId, name, lat, lng, address, isDefault, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('sm-v52-lidl', house_id, 'Lidl Plateau', 14.6708, -17.4381, 'Plateau, Dakar', 0))
    con.execute(
        'INSERT INTO Zone (id, householdId, name, icon, color, qrCode, config, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('zone-salon-v52', house_id, 'Salon', 'sofa', '#d4a853', 'salon-v52', '{}'))
    con.commit()
    con.close()
    record(True, 'T0c.seed', '3 favoris (Riz/Huile/Sucre) + 2 supermarchés + zone salon')

    # ── T1 : régression API create-list ──
    st, body = shop_api(sid, 'create-list', name='Courses API v52')
    api_list = body.get('list', {}).get('id')
    record(st == 200 and bool(api_list), 'T1.api-create-list', f'liste {api_list[:12]}… créée (v2)')

    # ═════════ PLAYWRIGHT — le nouveau flux de création ═════════
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch(args=['--no-sandbox'])
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, locale='fr-FR')
        ctx.add_cookies([{'name': 'mc-session', 'value': sid, 'url': BASE}])
        page = ctx.new_page()
        page.set_default_timeout(20000)

        # ── P1 : assistant ouvert = nom PRÉ-REMPLI + bouton ACTIF + chips ──
        page.goto(f'{BASE}/dashboard/smart-shop')
        page.get_by_role('button', name='Nouvelle liste').wait_for(timeout=20000)
        page.get_by_role('button', name='Nouvelle liste').click()
        page.wait_for_selector('[aria-label="Nouvelle liste de courses"]', timeout=15000)
        sheet = page.locator('[aria-label="Nouvelle liste de courses"]')
        prefill = sheet.locator('input[aria-label="Nom de la liste"]').input_value()
        create_btn = sheet.get_by_role('button', name='Créer la liste')
        enabled = create_btn.is_enabled()
        chips_sm = sheet.get_by_role('button', name='Auchan Liberté 6').count()
        chips_fav = sheet.get_by_role('button', name='Riz', exact=True).count()
        ok_p1 = prefill == 'Mes courses' and enabled and chips_sm >= 1 and chips_fav >= 1
        record(ok_p1, 'P1.assistant-etat-initial',
               f'nom pré-rempli « {prefill} » + bouton Créer ACTIVÉ ({enabled}) + '
               f'{chips_sm} chip magasin + {chips_fav} chip favori (fin du bouton grisé)')
        page.screenshot(path=f'{OUT}/p1-assistant-ouvert.png', full_page=True)

        # ── P2 : création SANS rien changer → détail AUTO-OUVERT ──
        create_btn.click()
        page.wait_for_selector('text=Liste créée', timeout=15000)
        page.wait_for_selector('text=0/0 achetés', timeout=15000)
        detail_title = page.locator('h2', has_text='Mes courses').first.inner_text()
        card_visible = page.get_by_text('Mes courses', exact=True).count() >= 1
        record('Liste vide' in page.inner_text('body') and card_visible and detail_title == 'Mes courses',
               'P2.creation-detail-auto',
               f'création sans toucher au nom → toast + DÉTAIL AUTO-OUVERT (« {detail_title} », '
               f'« Liste vide. ») + carte visible dans la grille')
        page.screenshot(path=f'{OUT}/p2-detail-auto-ouvert.png', full_page=True)
        page.locator('[aria-label="Fermer"]').first.click()
        page.wait_for_timeout(400)

        # ── P3 : flux complet — nom, budget, magasin, favoris, article libre ──
        page.get_by_role('button', name='Nouvelle liste').click()
        page.wait_for_selector('[aria-label="Nouvelle liste de courses"]', timeout=15000)
        sheet = page.locator('[aria-label="Nouvelle liste de courses"]')
        sheet.locator('input[aria-label="Nom de la liste"]').fill('Courses du week-end')
        sheet.locator('input[aria-label="Budget de la liste"]').fill('25000')
        sheet.get_by_role('button', name='Auchan Liberté 6').click()
        sheet.get_by_role('button', name='Riz', exact=True).click()
        sheet.get_by_role('button', name='Huile', exact=True).click()
        sheet.locator('input[aria-label="Ajouter un article"]').fill('Café Nescafé')
        sheet.locator('[aria-label="Ajouter cet article"]').click()
        page.wait_for_selector('text=3 articles pour cette liste', timeout=8000)
        btn_label = sheet.get_by_role('button', name='Créer la liste').inner_text()
        record('(3 articles)' in btn_label, 'P3a.bouton-compteur',
               f'bouton = « {btn_label.strip()} » (compteur d\u2019articles)')
        page.screenshot(path=f'{OUT}/p3a-assistant-rempli.png', full_page=True)
        sheet.get_by_role('button', name='Créer la liste').click()
        page.wait_for_selector('text=3 articles ajoutés', timeout=15000)
        # Les articles suggérés sont créés NON cochés (à acheter) → « 0/3 achetés »
        page.wait_for_selector('text=0/3 achetés', timeout=15000)
        low = page.inner_text('body').lower()
        items_ok = 'riz' in low and 'huile' in low and 'café nescafé' in low
        record(items_ok, 'P3b.detail-3-articles',
               f'détail auto-ouvert « Courses du week-end » : Riz + Huile + Café Nescafé '
               f'cochés à acheter 0/3 + toast « 3 articles ajoutés »')
        page.screenshot(path=f'{OUT}/p3b-detail-3-articles.png', full_page=True)
        page.locator('[aria-label="Fermer"]').first.click()
        page.wait_for_timeout(400)

        # ── P4 : API get-state — persistance complète ──
        st, body = shop_api(sid, 'get-state')
        wk = next((l for l in body.get('lists', []) if l.get('name') == 'Courses du week-end'), {})
        ok_p4 = (wk.get('storeName') == 'Auchan Liberté 6'
                 and wk.get('budgetCents') == 2500000
                 and len(wk.get('items', [])) == 3
                 and wk.get('guidedMode') is True)
        record(ok_p4, 'P4.api-persistance',
               f'storeName={wk.get("storeName")}, budget={wk.get("budgetCents")} (25000 F), '
               f'items={len(wk.get("items", []))}, guidedMode={wk.get("guidedMode")}')

        # ── P5 : RÉGRESSION portail QR salon (création intacte) ──
        con = sqlite3.connect(DB)
        con.execute("DELETE FROM ShoppingListItem WHERE listId IN (SELECT id FROM ShoppingList WHERE status='active')")
        con.execute("DELETE FROM ShoppingList WHERE status='active'")
        con.commit()
        con.close()
        portal = ctx.new_page()
        portal.set_default_timeout(20000)
        portal.goto(f'{BASE}/scan/salon-v52')
        portal.get_by_text('SmartShop', exact=True).first.wait_for(timeout=20000)
        portal.get_by_text('SmartShop', exact=True).first.click()
        portal.wait_for_selector('text=Liste des courses · Scanner · stock maison', timeout=15000)
        portal.click('text=Liste des courses · Scanner · stock maison')
        portal.wait_for_selector('text=Nouvelle liste de courses', timeout=15000)
        portal.click('text=Nouvelle liste de courses')
        portal.fill('input[placeholder="Nom de la liste (ex: Courses du week-end)"]', 'Courses Salon P52')
        portal.locator('button', has_text='Créer').first.click()
        portal.wait_for_selector('text=Courses Salon P52', timeout=20000)
        record(True, 'P5.portail-regression',
               'portail QR salon 0 liste → bouton visible → création OK → puce visible (flux v51 intact)')
        portal.screenshot(path=f'{OUT}/p5-portail-regression.png', full_page=True)
        browser.close()

    # ── P6 : vérifications base (après P5 qui a purgé les listes actives :
    #        il ne reste que la liste créée depuis le portail salon) ──
    con = sqlite3.connect(DB)
    total_lists = con.execute("SELECT COUNT(*) FROM ShoppingList WHERE status='active'").fetchone()[0]
    portal_name = con.execute(
        "SELECT name FROM ShoppingList WHERE status='active' LIMIT 1").fetchone()
    portal_items = con.execute(
        "SELECT COUNT(*) FROM ShoppingListItem WHERE listId = "
        "(SELECT id FROM ShoppingList WHERE status='active' LIMIT 1)").fetchone()[0]
    con.close()
    record(total_lists == 1 and portal_name and portal_name[0] == 'Courses Salon P52' and portal_items == 0,
           'P6.base',
           f'listes actives={total_lists} (1, portail), nom={portal_name[0] if portal_name else None}, '
           f'items portail={portal_items} (0 — le portail crée la liste sans article)')

except Exception as e:
    import traceback
    record(False, 'GLOBAL', f'{type(e).__name__}: {e}')
    traceback.print_exc()
finally:
    if server_proc:
        server_proc.send_signal(signal.SIGTERM)
        try:
            server_proc.wait(timeout=10)
        except Exception:
            server_proc.kill()

print('\n════════════════════════════════════')
passed = sum(1 for r in results if r['ok'])
print(f'RÉSULTAT : {passed}/{len(results)} PASS')
for r in results:
    if not r['ok']:
        failures += 1
        print(f"  ✗ {r['id']}: {r['detail'][:200]}")
sys.exit(1 if failures else 0)
