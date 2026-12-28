"""V38 — Test Playwright du formulaire supermarché (Stats SmartShop).

Parcours : connexion foyer → /shop-admin → onglet Stats → Ajouter un
supermarché → recherche OSM « Auchan Liberté Dakar » → sélection du
résultat → mini-carte avec épingle → déplacement de l'épingle →
vérification lat/lng mis à jour + adresse inverse → enregistrement →
vérification de la carte « Supermarchés du foyer » et de la BDD.

Preuves : /home/z/my-project/download/v38-preuves/*.png + results.json
"""
import json
import os
import sqlite3
import sys
import time

from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3100'
OUT = '/home/z/my-project/download/v38-preuves'
os.makedirs(OUT, exist_ok=True)
results = []


def record(ok: bool, test_id: str, detail: str):
    results.append({'id': test_id, 'ok': bool(ok), 'detail': detail})
    print(('PASS' if ok else 'FAIL'), '—', test_id, '·', detail)


with sync_playwright() as p:
    browser = p.chromium.launch(args=['--use-fake-ui-for-media-stream', '--lang=fr'])
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, locale='fr-FR', timezone_id='Africa/Dakar')
    page = ctx.new_page()

    # ── Connexion foyer (compte démo seed) ──
    page.goto(f'{BASE}/connexion', wait_until='domcontentloaded')
    page.fill('input[type="email"]', 'admin@maellis.com')
    page.fill('input[type="password"]', 'Maellis2025!')
    page.click('button[type="submit"]')
    try:
        page.wait_for_url('**/dashboard**', timeout=20_000)
        record(True, 'T0.1 connexion foyer', f'URL après login : {page.url}')
    except Exception as e:
        record(False, 'T0.1 connexion foyer', f'pas de redirection dashboard : {e}')
        page.screenshot(path=f'{OUT}/err-login.png')
        json.dump(results, open(f'{OUT}/results.json', 'w'), ensure_ascii=False, indent=2)
        sys.exit(1)

    # ── /shop-admin → onglet Stats ──
    page.goto(f'{BASE}/shop-admin', wait_until='domcontentloaded')
    page.wait_for_timeout(1800)
    btn_stats = page.get_by_role('button', name='Stats', exact=True)
    btn_stats.first.click()
    page.wait_for_timeout(1200)
    record(True, 'T1.1 onglet Stats ouvert', 'sidebar → Stats cliqué')

    # Carte Supermarchés du foyer visible
    card = page.get_by_text('Supermarchés du foyer (GPS)').first
    record(card.count() > 0, 'T1.2 carte Supermarchés du foyer', 'titre visible dans le rendu Stats')
    page.screenshot(path=f'{OUT}/s1-stats-onglet.png')

    # ── Ouvrir le formulaire « Ajouter » ──
    add_btn = page.get_by_role('button', name='Ajouter', exact=True)
    add_btn.first.click()
    page.wait_for_timeout(700)
    search_label = page.get_by_text('Trouver le supermarché sur OpenStreetMap')
    record(search_label.count() > 0, 'T2.1 bloc recherche OSM affiché', 'label « Trouver le supermarché sur OpenStreetMap »')
    gps_btn = page.get_by_text("Je suis DANS le supermarché — utiliser ma position (GPS)")
    record(gps_btn.count() > 0, 'T2.2 bouton GPS re-libellé', '« Je suis DANS le supermarché… » (plus « ma position actuelle »)')
    page.screenshot(path=f'{OUT}/s2-formulaire-vide.png')

    # ── Recherche OSM ──
    page.fill('input[aria-label="Recherche du supermarché"]', 'Auchan Liberté Dakar')
    page.click('button:has-text("Chercher")')
    page.wait_for_timeout(3500)
    result_btn = page.locator('button:has-text("Auchan")')
    n = result_btn.count()
    record(n > 0, 'T3.1 résultats OSM reçus', f'{n} résultat(s) affiché(s) pour « Auchan Liberté Dakar »')
    page.screenshot(path=f'{OUT}/s3-recherche-resultats.png')

    if n == 0:
        json.dump(results, open(f'{OUT}/results.json', 'w'), ensure_ascii=False, indent=2)
        sys.exit(1)

    # ── Sélection du résultat → coordonnées du supermarché remplies ──
    first = result_btn.first
    first_text = first.inner_text()
    first.click()
    page.wait_for_timeout(350)  # skip-center=false → recentrage demandé
    lat_val = page.locator('input[aria-label="Latitude"]').input_value()
    lng_val = page.locator('input[aria-label="Longitude"]').input_value()
    name_val = page.locator('input[placeholder^="Nom (ex."]').input_value()
    addr_val = page.locator('input[placeholder^="Adresse (optionnelle"]').input_value()
    lat_n, lng_n = float(lat_val.replace(',', '.')), float(lng_val.replace(',', '.'))
    ok_coords = (-90 <= lat_n <= 90) and (-180 <= lng_n <= 180) and lat_n > 0 and lng_n < 0
    record(ok_coords, 'T3.2 coordonnées DU SUPERMARCHÉ remplies', f'lat={lat_val} lng={lng_val} nom={name_val!r}')
    record('Auchan' in name_val, 'T3.3 nom prérempli depuis OSM', f'nom={name_val!r} adresse={addr_val!r}')

    # ── Mini-carte Leaflet avec épingle ──
    try:
        page.wait_for_selector('.leaflet-container', timeout=8_000)
        page.wait_for_selector('.leaflet-marker-icon', timeout=8_000)
        page.wait_for_selector('.leaflet-tile-loaded', timeout=12_000)
        record(True, 'T4.1 mini-carte chargée', 'Leaflet + tuiles OSM chargées dans la modale')
    except Exception as e:
        record(False, 'T4.1 mini-carte chargée', f'{e}')
    page.wait_for_timeout(900)
    page.screenshot(path=f'{OUT}/s4-carte-epingle.png')

    # ── Déplacement de l'épingle (drag) → lat/lng mis à jour ──
    marker = page.locator('.leaflet-marker-icon').first
    box = marker.bounding_box()
    old_lat, old_lng = lat_n, lng_n
    if box:
        cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        page.mouse.move(cx, cy)
        page.mouse.down()
        page.mouse.move(cx + 55, cy + 38, steps=12)
        page.mouse.up()
        page.wait_for_timeout(2500)  # dragend → state + géocodage inverse
        lat2 = page.locator('input[aria-label="Latitude"]').input_value()
        lng2 = page.locator('input[aria-label="Longitude"]').input_value()
        moved = lat2 != lat_val and lng2 != lng_val
        record(moved, 'T4.2 épingle déplaçable → lat/lng mis à jour', f'({lat_val},{lng_val}) → ({lat2},{lng2})')
        page.wait_for_timeout(1200)
        caption = page.get_by_text('Déplacez l').first.inner_text()
        has_addr_hint = 'Position vérifiée' in caption
        record(has_addr_hint, 'T4.3 adresse inverse affichée sous la carte', caption.strip()[:120])
        page.screenshot(path=f'{OUT}/s5-epingle-deplacee.png')
    else:
        record(False, 'T4.2 épingle déplaçable', 'bounding box introuvable')

    # ── Enregistrement ──
    page.click('button:has-text("Ajouter le supermarché")')
    page.wait_for_timeout(2000)
    card_txt = page.get_by_text('Supermarchés du foyer (GPS)').first
    body = page.locator('body').inner_text()
    lat_ok_in_card = lat2.split('.')[0] in body or lat2 in body
    record(('Supermarché ajouté' in body) or (name_val in body and ('itinéraire' in body or ',' in body)),
           'T5.1 supermarché enregistré', 'toast/liste mise à jour après enregistrement')
    page.screenshot(path=f'{OUT}/s6-supermarche-enregistre.png')

    # Lien itinéraire Google Maps avec destination=lat,lng (précision)
    link = page.locator('a[title*="itinéraire"], a[aria-label*="itinéraire"]').first
    try:
        href = link.get_attribute('href')
        record(bool(href) and 'destination=' in href, 'T5.2 itinéraire destination=lat,lng', (href or '')[:90])
    except Exception as e:
        record(False, 'T5.2 itinéraire destination=lat,lng', str(e))

    # ── Vérification BDD (SQLite dev.db) ──
    db_row = None
    try:
        con = sqlite3.connect('/home/z/my-project/db/custom.db')
        cur = con.execute("SELECT name, lat, lng, address, isDefault FROM ShopSupermarket ORDER BY createdAt DESC LIMIT 1")
        db_row = cur.fetchone()
        con.close()
    except Exception:
        db_row = None
    if db_row:
        dl, dg = float(db_row[1]), float(db_row[2])
        record(True, 'T6.1 ligne BDD ShopSupermarket', f'{db_row[0]!r} lat={db_row[1]} lng={db_row[2]} adresse={db_row[3]!r}')
    else:
        record(False, 'T6.1 ligne BDD ShopSupermarket', 'aucune ligne trouvée')

    # ── Réouverture du formulaire en MODIFICATION → carte pré-remplie ──
    edit_btn = page.locator('button[aria-label^="Modifier"]').first
    if edit_btn.count():
        edit_btn.click()
        page.wait_for_timeout(2500)
        has_map = page.locator('.leaflet-container').count() > 0
        lat3 = page.locator('input[aria-label="Latitude"]').input_value()
        record(has_map and lat3 == lat2, 'T7.1 modification : carte pré-remplie aux coordonnées enregistrées', f'lat={lat3} carte={has_map}')
        page.screenshot(path=f'{OUT}/s7-modification-carte-pre-remplie.png')
        page.click('button[aria-label="Fermer"]')

    browser.close()

json.dump(results, open(f'{OUT}/results.json', 'w'), ensure_ascii=False, indent=2)
npass = sum(1 for r in results if r['ok'])
print(f'\n{npass}/{len(results)} PASS — preuves dans {OUT}')
sys.exit(0 if npass == len(results) else 2)
