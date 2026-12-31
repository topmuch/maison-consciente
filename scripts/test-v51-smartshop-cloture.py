#!/usr/bin/env python3
"""TEST V51 — SMARTSHOP : CLÔTURE EN SCAN DIRECT + CRÉATION DE LISTE PARTOUT

Tickets utilisateur (31/12, test supermarché réel) :
  1 « j'avais pas fait de liste de courses, j'ai commencé à scanner les
    produits, tout marche — mais dès que j'ai fini les courses il n'y a
    PAS DE BOUTON CLÔTURER LA CAISSE comme la version avec une liste ;
    les courses que j'ai faites sont sur l'app mais impossible de
    clôturer » → il faut : clôture possible en scan direct + télécharger
    le ticket + tout envoyer au frigo.
  2 « dans le dashboard SmartShop impossible de créer une liste de
    courses » → dans les portails QR le bouton « Nouvelle liste »
    n'existait QUE si au moins une liste active était déjà présente.

CAUSES RACINES trouvées :
  • add-item créait les produits scannés NON COCHÉS et le bouton vert
    « Clôturer la session » n'apparaissait que si TOUTE la liste était
    cochée (allDone) → en scan direct (sans liste préparée) il n'apparaît
    JAMAIS.
  • produit INCONNU sans liste active : jamais ajouté à une liste.
  • portails QR : bloc création de liste conditionné à lists.length > 0.

Build PRODUCTION standalone (port 3100), base VIERGE + semis :

  T0   /api/health → version 2.16.1-v51.0
  T0b  login dashboard (cookie + x-session-id)
  T1   create-list (API v2) → liste créée
  T2   add-item isChecked:true → article CRÉÉ COCHÉ (checkedBy rempli)
  T3   re-scan même code-barres → FUSION quantité 2 (pas de doublon)
  T4   add-item SANS isChecked (ajout manuel) → NON coché (régression :
       les articles « prévus » restent à cocher)
  T5   close-session → session clôturée + frigo rempli UNIQUEMENT avec
       les articles achetés + liste passée « completed »
  P1   PWA /shop?ean= (scan direct SANS liste) → fiche produit →
       « Ajouter à la liste » → écran Liste : article COCHÉ 1/1 +
       BOUTON VERT « 🎉 Clôturer la session » VISIBLE (le cœur du ticket 1)
  P2   Écran clôture : récapitulatif + magasin + TOTAL
  P3   « 💾 Clôturer et ajouter au frigo » → « 🎉 Courses terminées ! » +
       « Frigo rempli automatiquement » + « 📥 Télécharger ticket »
  P4   CTA PARTIEL : ajout manuel non coché → « 🧾 Clôturer la caisse (1) »
       + FAB scanner toujours présent ; écran clôture → bloc « Pas encore
       achetés » cochable → l'article bascule dans le récapitulatif
  P5   DASHBOARD : « Nouvelle liste » → modale → « Créer la liste » →
       la carte de la liste apparaît (ticket 2)
  P6   PORTAIL QR Salon avec ZÉRO liste active : bouton « Nouvelle liste
       de courses » VISIBLE (le correctif v51) → création OK → puce liste
  P7   Base : ShoppingSession closed (2 lignes), FridgeItem +3,
       ShoppingList ×2 completed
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
DB = f'{REPO}/prisma/dev-v51.db'
BASE = 'http://127.0.0.1:3100'
OUT = f'{REPO}/evidence/v51-smartshop-cloture-scan-direct'
results = []

EMAIL, PASSWORD = 'admin@maison-consciente.com', 'MaisonAdmin2025!'
BARCODE_1 = '2000000000017'   # Riz basmati 5 kg — 4 500 F
BARCODE_2 = '2000000000024'   # Huile de tournesol 1L — 1 250 F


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
    # le build copie le .env du repo dans standalone → il ÉCRASERAIT la
    # DATABASE_URL du test ; on le supprime (l'env du processus prime).
    nested_env = f'{nested}/.env'
    if os.path.exists(nested_env):
        os.remove(nested_env)
    # libérer le port 3100 (un ancien next-server renommé peut traîner)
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
        stdout=open('/tmp/server-v51-test.log', 'ab'),
        stderr=open('/tmp/server-v51-test.log', 'ab'))
    up = False
    for _ in range(40):
        time.sleep(0.5)
        try:
            st, body = http(f'{BASE}/api/health')
            if st == 200 and 'v51' in str(body.get('version')):
                up = True
                break
        except OSError:
            continue
    if not up:
        raise RuntimeError('serveur standalone jamais prêt')
    record('v51' in str(body.get('version')), 'T0.health', f'version {body.get("version")}')

    # ── session dashboard ──
    st, body = http(f'{BASE}/api/auth/login', {'email': EMAIL, 'password': PASSWORD})
    if st != 200:
        http(f'{BASE}/api/auth/register', {'email': EMAIL, 'name': 'Admin Test',
                                           'password': PASSWORD, 'householdName': 'Foyer V51'})
        st, body = http(f'{BASE}/api/auth/login', {'email': EMAIL, 'password': PASSWORD})
    sid = body['sessionId']
    record(st == 200 and bool(sid), 'T0b.login', f'x-session-id {sid[:16]}…')

    # ── semis : catalogue + prix (2 produits connus) + zone Salon.
    #    AUCUNE liste active : le scénario EXACT du ticket (scan direct). ──
    con = sqlite3.connect(DB)
    house_id = con.execute('SELECT id FROM Household LIMIT 1').fetchone()[0]
    user_id = con.execute('SELECT id FROM User LIMIT 1').fetchone()[0]
    catalog = [
        (BARCODE_1, 'Riz basmati 5 kg', 'Alimentation', 'alimentaire', 450000),
        (BARCODE_2, 'Huile de tournesol 1L', 'Épicerie', 'alimentaire', 125000),
    ]
    for bc, name, brand, cat, price in catalog:
        con.execute(
            'INSERT INTO ProductCatalog (id, householdId, barcode, name, brand, category, '
            'lastPriceCents, lastBoughtAt, source, createdAt, updatedAt) '
            'VALUES (?,?,?,?,?,?,?,datetime("now"),"manual",datetime("now"),datetime("now"))',
            (f'cat-{bc}', house_id, bc, name, brand, cat, price))
        con.execute(
            'INSERT INTO PriceHistory (id, householdId, barcode, productName, priceCents, recordedAt) '
            'VALUES (?,?,?,?,?,datetime("now","-7 days"))',
            (f'ph-{bc}-1', house_id, bc, name, price))
        con.execute(
            'INSERT INTO PriceHistory (id, householdId, barcode, productName, priceCents, recordedAt) '
            'VALUES (?,?,?,?,?,datetime("now"))',
            (f'ph-{bc}-2', house_id, bc, name, price))
    con.execute(
        'INSERT INTO Zone (id, householdId, name, icon, color, qrCode, config, createdAt, updatedAt) '
        'VALUES (?,?,?,?,?,?,?,datetime("now"),datetime("now"))',
        ('zone-salon-v51', house_id, 'Salon', 'sofa', '#d4a853', 'salon-v51', '{}'))
    con.commit()
    lists_before = con.execute('SELECT COUNT(*) FROM ShoppingList').fetchone()[0]
    con.close()
    record(lists_before == 0, 'T0c.seed', f'catalogue 2 produits + zone salon, listes actives={lists_before} (scan direct pur)')

    # ═════════ API : add-item isChecked / fusion / clôture ═════════
    st, body = shop_api(sid, 'create-list', name='Courses API v51')
    list_id = body.get('list', {}).get('id')
    record(st == 200 and bool(list_id), 'T1.create-list', f'liste {list_id[:12]}… créée')

    st, body = shop_api(sid, 'add-item', listId=list_id, name='Riz basmati 5 kg',
                        barcode=BARCODE_1, quantity=1, unit='sachet',
                        category='alimentaire', priceCents=450000, isChecked=True)
    it = body.get('item', {})
    record(st == 200 and it.get('isChecked') is True and it.get('checkedBy'), 'T2.add-item-checked',
           f'"{it.get("productName")}" isChecked={it.get("isChecked")} checkedBy={it.get("checkedBy")}')

    st, body = shop_api(sid, 'add-item', listId=list_id, name='Riz basmati 5 kg',
                        barcode=BARCODE_1, quantity=1, unit='sachet',
                        category='alimentaire', priceCents=450000, isChecked=True)
    merged = body.get('item', {})
    record(st == 200 and merged.get('quantity') == 2, 'T3.dedup-same-barcode',
           f're-scan même code-barres → fusion quantité={merged.get("quantity")} (merged={body.get("merged")})')

    st, body = shop_api(sid, 'add-item', listId=list_id, name='Savon de Marseille',
                        quantity=1, unit='pièce', category='hygiène', priceCents=50000)
    unchecked = body.get('item', {})
    record(st == 200 and unchecked.get('isChecked') is False, 'T4.manual-unchecked',
           f'ajout manuel SANS isChecked → isChecked={unchecked.get("isChecked")} (régression OK)')

    st, body = shop_api(sid, 'close-session', listId=list_id, storeName='Auchan Test')
    receipt = body.get('receipt', {})
    fridge = body.get('fridgeItems', [])
    ok_close = (st == 200 and body.get('session', {}).get('status') == 'closed'
                and receipt.get('totalCents') == 900000 and len(fridge) == 1)
    record(ok_close, 'T5.close-session',
           f'session closed, total={receipt.get("totalCents")} (2×450000), frigo={len(fridge)} article (seulement les achetés), ticket={receipt.get("ticketId")}')

    con = sqlite3.connect(DB)
    lst = con.execute('SELECT status FROM ShoppingList WHERE id=?', (list_id,)).fetchone()
    con.close()
    record(lst and lst[0] == 'completed', 'T5b.list-completed', f'statut liste={lst[0] if lst else None}')

    # ═════════ PLAYWRIGHT — PWA /shop scan direct + dashboard + portail ═════════
    from playwright.sync_api import sync_playwright

    def nav_list(pg):
        """Va à l'écran Liste : barre basse si visible, sinon rechargement
        + splash « Appuyez pour entrer » (écrans plein écran scanner/fiche)."""
        if pg.locator('nav').get_by_text('Liste', exact=True).count() == 0:
            pg.goto(f'{BASE}/shop')
            pg.wait_for_selector('text=Appuyez pour entrer', timeout=20000)
            pg.click('text=Appuyez pour entrer')
            pg.wait_for_selector('nav', timeout=15000)
        pg.locator('nav').get_by_text('Liste', exact=True).click()

    with sync_playwright() as p:
        browser = p.chromium.launch(args=['--no-sandbox'])
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, locale='fr-FR')
        # Cookie de session foyer (la PWA /shop exige la session)
        ctx.add_cookies([{'name': 'mc-session', 'value': sid, 'url': BASE}])
        page = ctx.new_page()
        page.set_default_timeout(15000)

        # ── P1 : scan direct SANS liste → article coché + bouton clôture VERT ──
        page.goto(f'{BASE}/shop?ean={BARCODE_2}')
        page.wait_for_selector('text=Ajouter à la liste', timeout=20000)
        page.click('text=Ajouter à la liste')
        page.wait_for_timeout(1200)
        nav_list(page)
        page.wait_for_selector('text=Huile de tournesol 1L', timeout=15000)
        body_text = page.inner_text('body')
        cloture_visible = 'Clôturer la session' in body_text
        record(cloture_visible, 'P1.scan-direct-cloture-btn',
               f'scan direct sans liste : huile ajoutée COCHÉE + bouton « 🎉 Clôturer la session » VISIBLE ({cloture_visible})')
        page.screenshot(path=f'{OUT}/p1-scan-direct-cloture.png', full_page=True)

        # ── P2 : écran clôture — récapitulatif + TOTAL ──
        page.click('text=Clôturer la session')
        page.wait_for_selector('text=Magasin', timeout=15000)
        body_text = page.inner_text('body')
        ok_recap = ('Huile de tournesol 1L' in body_text and 'TOTAL' in body_text
                    and '1 250' in body_text.replace('\u202f', ' ').replace('\xa0', ' ').replace('  ', ' '))
        page.fill('input[placeholder="Ex. Auchan Liberté 6"]', 'Auchan Liberté 6')
        record(ok_recap, 'P2.ecran-cloture-recap', f'récap huile + TOTAL 1 250 F + magasin rempli ({ok_recap})')
        page.screenshot(path=f'{OUT}/p2-ecran-cloture.png', full_page=True)

        # ── P3 : clôture → confettis + frigo + ticket ──
        page.click('text=Clôturer et ajouter au frigo')
        page.wait_for_selector('text=Courses terminées', timeout=20000)
        body_text = page.inner_text('body')
        ok_done = ('Frigo rempli automatiquement' in body_text
                   and 'Télécharger ticket' in body_text and 'WhatsApp' in body_text)
        record(ok_done, 'P3.cloture-frigo-ticket',
               f'« 🎉 Courses terminées ! » + « Frigo rempli automatiquement » + « 📥 Télécharger ticket » + WhatsApp ({ok_done})')
        page.screenshot(path=f'{OUT}/p3-cloture-frigo-ticket.png', full_page=True)
        page.click("text=Retour à l'accueil")

        # ── P4 : CTA partiel + cochage DEPUIS l'écran clôture ──
        # 1) scan direct d'un 2e produit → « Mes courses » auto (riz coché)
        page.goto(f'{BASE}/shop?ean={BARCODE_1}')
        page.wait_for_selector('text=Ajouter à la liste', timeout=20000)
        page.click('text=Ajouter à la liste')
        page.wait_for_timeout(1200)
        nav_list(page)
        page.wait_for_selector('text=Riz basmati 5 kg', timeout=15000)
        # 2) ajout manuel NON coché (article « prévu », pas encore acheté)
        page.click('text=Ajouter un article manuellement')
        page.fill('input[placeholder="Nom du produit"]', 'Eau Vittel 1,5L')
        page.fill('input[placeholder="Prix F"]', '500')
        page.click('text=Ajouter à la liste')
        page.wait_for_timeout(1200)
        body_text = page.inner_text('body')
        partial_ok = 'Clôturer la caisse (1)' in body_text
        fab_ok = page.locator('[aria-label="Scanner le prochain article"]').count() >= 1
        record(partial_ok and fab_ok, 'P4a.cta-partiel',
               f'1 acheté + 1 non coché → « 🧾 Clôturer la caisse (1) » visible ({partial_ok}) + FAB scanner conservé ({fab_ok})')
        page.screenshot(path=f'{OUT}/p4a-cta-partiel.png', full_page=True)

        page.click('text=Clôturer la caisse')
        page.wait_for_selector('text=Pas encore achetés', timeout=15000)
        body_text = page.inner_text('body')
        # récap = le RIZ (coché) ; l'EAU (non cochée) dans « Pas encore achetés »
        # (libellé rendu en MAJUSCULES par la classe uppercase → comparaison insensible)
        low = body_text.lower()
        recap1 = 'riz basmati 5 kg' in low and 'pas encore achetés (1)' in low
        if not recap1:
            print('   [debug P4b] body clôture :', body_text[:600].replace('\n', ' | '), flush=True)
        page.click('text=Eau Vittel 1,5L')
        page.wait_for_timeout(1200)
        body_text = page.inner_text('body')
        moved = 'Pas encore achetés' not in body_text
        page.click('text=Clôturer et ajouter au frigo')
        page.wait_for_selector('text=Courses terminées', timeout=20000)
        record(recap1 and moved, 'P4b.coche-depuis-cloture',
               f'écran clôture : récap 1 article + « Pas encore achetés (1) » → tap = coché → re-clôture OK ({recap1 and moved})')
        page.screenshot(path=f'{OUT}/p4b-coche-depuis-cloture.png', full_page=True)

        # ── P5 : DASHBOARD — création de liste (ticket 2) ──
        dash = ctx.new_page()
        dash.set_default_timeout(20000)
        dash.goto(f'{BASE}/dashboard/smart-shop')
        dash.get_by_role('button', name='Nouvelle liste').wait_for(timeout=20000)
        dash.get_by_role('button', name='Nouvelle liste').click()
        dash.fill('input[placeholder="Nom (ex. Courses de la semaine)"]', 'Courses P51 Dashboard')
        dash.get_by_role('button', name='Créer la liste').click()
        dash.wait_for_selector('text=Courses P51 Dashboard', timeout=20000)
        record(True, 'P5.dashboard-create-list',
               'dashboard : « Nouvelle liste » → modale → « Créer la liste » → carte « Courses P51 Dashboard » visible')
        dash.screenshot(path=f'{OUT}/p5-dashboard-create-list.png', full_page=True)

        # ── P6 : PORTAIL QR Salon avec ZÉRO liste active (le bug v51) ──
        con = sqlite3.connect(DB)
        con.execute("DELETE FROM ShoppingListItem WHERE listId IN (SELECT id FROM ShoppingList WHERE status='active')")
        con.execute("DELETE FROM ShoppingList WHERE status='active'")
        con.commit()
        con.close()
        portal = ctx.new_page()
        portal.set_default_timeout(20000)
        portal.goto(f'{BASE}/scan/salon-v51')
        # 1) onglet SmartShop du portail
        portal.get_by_text('SmartShop', exact=True).first.wait_for(timeout=20000)
        portal.get_by_text('SmartShop', exact=True).first.click()
        # 2) la section SmartShop est un ACCORDÉON → l'ouvrir
        portal.wait_for_selector('text=Liste des courses · Scanner · stock maison', timeout=15000)
        portal.click('text=Liste des courses · Scanner · stock maison')
        # 3) ZÉRO liste active → le bouton v51 doit être VISIBLE
        portal.wait_for_selector('text=Nouvelle liste de courses', timeout=15000)
        portal.click('text=Nouvelle liste de courses')
        portal.fill('input[placeholder="Nom de la liste (ex: Courses du week-end)"]', 'Courses Salon P51')
        portal.locator('button', has_text='Créer').first.click()
        portal.wait_for_selector('text=Courses Salon P51', timeout=20000)
        record(True, 'P6.portail-create-list-zero',
               'portail QR salon avec 0 liste active : bouton « Nouvelle liste de courses » VISIBLE (correctif) → création OK → puce visible')
        portal.screenshot(path=f'{OUT}/p6-portail-create-list.png', full_page=True)

        browser.close()

    # ── P7 : vérifications base ──
    con = sqlite3.connect(DB)
    sessions_closed = con.execute("SELECT COUNT(*) FROM ShoppingSession WHERE status='closed'").fetchone()[0]
    total_items = 0
    for row in con.execute("SELECT items FROM ShoppingSession WHERE status='closed'"):
        try:
            total_items += len(json.loads(row[0]))
        except Exception:
            pass
    fridge_count = con.execute("SELECT COUNT(*) FROM FridgeItem WHERE addedFrom='smartshop'").fetchone()[0]
    completed = con.execute("SELECT COUNT(*) FROM ShoppingList WHERE status='completed'").fetchone()[0]
    con.close()
    record(sessions_closed == 3 and total_items == 4 and fridge_count == 4 and completed == 3,
           'P7.base-sessions-frigo',
           f'sessions closed={sessions_closed} (3), lignes tickets={total_items} (4), frigo smartshop={fridge_count} (4), listes completed={completed} (3)')

except Exception as e:
    record(False, 'GLOBAL', f'{type(e).__name__}: {e}')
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
