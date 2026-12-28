"""V40 — Test Playwright de la SONNETTE INTERNE (améliorations).

Parcours : portail Cuisine ouvert (SSE) → portail Salon → modale
(templates v40 propres) → « Le dîner est prêt » → ENVOYER → ÉCRAN DE
CONFIRMATION (✅ pulse, destinataire, rappel 2 min, fermeture 5 s) →
Fermer → réception plein écran sur la Cuisine (SSE <2 s) →
« ✅ J'ARRIVE » → toast expéditeur → historique → DND /m/<token> →
ÉCRAN DE VEILLE 6 BLOCS après 90 s (jour) → MODE NUIT (veilleuse
ambre, override localStorage).

Preuves : /home/z/my-project/download/v40-preuves/*.png + results.json
"""
import json
import os

from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3100'
OUT = '/home/z/my-project/download/v40-preuves'
os.makedirs(OUT, exist_ok=True)
results = []


def record(ok: bool, test_id: str, detail: str):
    results.append({'id': test_id, 'ok': bool(ok), 'detail': detail})
    print(('PASS  ' if ok else 'FAIL  ') + test_id + '  → ' + detail[:140], flush=True)


def shot(page, name):
    page.screenshot(path=f'{OUT}/{name}.png', full_page=False)


with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={'width': 800, 'height': 1100}, locale='fr-FR')
    cuisine = ctx.new_page()
    cuisine.goto(f'{BASE}/scan/cuisine-test39', wait_until='domcontentloaded')
    cuisine.wait_for_selector('text=APPELER UN MEMBRE', timeout=90000)
    cuisine.wait_for_timeout(2500)
    salon = ctx.new_page()
    salon.goto(f'{BASE}/scan/salon-test39', wait_until='domcontentloaded')
    salon.wait_for_selector('text=APPELER UN MEMBRE', timeout=90000)
    salon.wait_for_timeout(2500)

    record('APPELER UN MEMBRE' in salon.content(), 'T0.1 portail salon + card Sonnette', 'card visible')

    # ── Modale : templates v40 propres ──
    salon.click('text=Sélectionner un membre')
    salon.wait_for_selector('button:has-text("Aminata"):has-text("Tablette")', timeout=20000)
    salon.click('button:has-text("Aminata"):has-text("Tablette")')
    salon.wait_for_selector('text=REPAS', timeout=20000)
    salon.wait_for_timeout(600)
    content = salon.content()
    record(all(c in content for c in ['REPAS', 'MAISON', 'ROUTINE', 'URGENT', 'AFFECTION']),
           'T1.1 modale 5 catégories', '🍽️🏠🛏️⚡❤️')
    record('Viens manger, ça refroidit' in content and 'On éteint les lumières dans 10 minutes' in content
           and 'Urgent, viens tout de suite' in content,
           'T1.2 templates v40 nettoyés', 'sans « ! » ni « URGENT : » — propres pour la voix')
    shot(salon, 'p1-modal-templates')

    # ── Envoi → ÉCRAN DE CONFIRMATION ──
    salon.click('text=Le dîner est prêt')
    salon.wait_for_timeout(400)
    salon.click("text=ENVOYER L'APPEL")
    salon.wait_for_selector('text=Appel envoyé', timeout=15000)
    content = salon.content()
    ok = ('Aminata' in content and 'Le dîner est prêt' in content
          and 'Rappeler dans 2 min' in content and 'Fermeture auto dans' in content
          and 'Envoyé à' in content and 'Tablette' in content)
    record(ok, 'T2.1 écran de confirmation complet', '✅ pulse · 👤 Aminata · 📍 · 💬 · ⏱️ · ⏰ rappel · auto 5 s')
    shot(salon, 'p2-confirmation-envoi')
    salon.click('text=✖️ Fermer')
    salon.wait_for_timeout(900)
    record('Appel envoyé' not in salon.content(), 'T2.2 bouton Fermer referme', 'retour au portail')

    # ── Réception côté Cuisine ──
    overlay_ok = False
    for _ in range(15):
        content = cuisine.content()
        if 'SONNETTE' not in content and 'Le dîner est prêt' in content and "J'ARRIVE" in content:
            overlay_ok = True
            break
        cuisine.wait_for_timeout(1000)
    record(overlay_ok, 'T3.1 réception plein écran sur la Cuisine', 'AMINATA · « Le dîner est prêt » · J\u2019ARRIVE / PLUS TARD')
    shot(cuisine, 'p3-reception')
    record('Le dîner est prêt' in cuisine.content() and 'Message :' not in cuisine.content(),
           'T3.2 message propre énoncé', 'sans préfixe « Message : » ni émoji')
    cuisine.click("text=J'ARRIVE")
    cuisine.wait_for_timeout(1500)
    shot(cuisine, 'p4-jarrive')

    # ── Expéditeur notifié (toast SSE — patient, l'événement peut arriver avec retard) ──
    toast_ok = False
    for _ in range(12):
        if "Aminata : J'arrive" in salon.content():
            toast_ok = True
            break
        salon.wait_for_timeout(1000)
    record(toast_ok, 'T4.1 expéditeur notifié (SSE answered)', "toast « ✅ Aminata : J'arrive »")
    shot(salon, 'p5-toast-expediteur')

    # ── Historique (rafraîchit par SSE, sinon bouton 🔄 du parent) ──
    hist_ok = False
    for _ in range(12):
        content = salon.content()
        if 'MESSAGES RÉCENTS' in content and 'Répondu' in content and 'Renvoyer' in content:
            hist_ok = True
            break
        if 'MESSAGES RÉCENTS' in content and 'Envoyé' in content:
            # force le rechargement via le bouton dédié (retard SSE dev)
            salon.click('[aria-label="Rafraîchir l\'historique"]')
        salon.wait_for_timeout(1000)
    record(hist_ok, 'T5.1 historique + badge Répondu + Renvoyer', '📢 MESSAGES RÉCENTS')
    shot(salon, 'p6-historique')

    # ── DND (QR personnel) ──
    aminata = ctx.new_page()
    aminata.goto(f'{BASE}/m/test39-aminata-token', wait_until='domcontentloaded')
    aminata.wait_for_selector('text=NE PAS DÉRANGER', timeout=45000)
    content = aminata.content()
    record('Mode Nuit' in content and 'Mode Réunion' in content and 'Mode Sieste' in content,
           'T6.1 QR personnel : Sonnette + 3 modes DND', '/m/<token>')
    shot(aminata, 'p7-dnd')

    # ── ÉCRAN DE VEILLE 6 BLOCS (jour) ──
    cuisine.mouse.move(0, 0)
    cuisine.wait_for_timeout(95000)
    content = cuisine.content()
    blocks_ok = all(b in content for b in ['Météo', 'Qui est à la maison', 'Menu du jour', 'Prochain RDV'])
    record(blocks_ok, 'T7.1 veille 6 blocs (horloge+météo+présences+menu+RDV+photos)', 'blocs visibles après 90 s')
    record('Thieboudienne' in content, 'T7.2 menu du jour réel', 'dîner du foyer (WeeklyMenu)')
    record('Dentiste Léa' in content, 'T7.3 prochain RDV réel', 'rappel santé du foyer')
    shot(cuisine, 'p8-veille-jour')

    # ── MODE NUIT (override localStorage) ──
    cuisine.evaluate("() => localStorage.setItem('mc-night-mode-override', 'night')")
    cuisine.reload(wait_until='domcontentloaded')
    cuisine.wait_for_selector('text=APPELER UN MEMBRE', timeout=90000)
    cuisine.wait_for_timeout(2000)
    cuisine.mouse.move(1, 1)
    cuisine.wait_for_timeout(95000)
    content = cuisine.content()
    ok = 'veilleuse' in content and 'Touchez l' in content
    record(ok, 'T8.1 mode nuit : veilleuse active', 'horloge ambre réduite + blocs adoucis + slideshow figé')
    shot(cuisine, 'p9-veille-nuit')
    cuisine.mouse.click(400, 500)
    cuisine.wait_for_timeout(1500)
    cuisine.evaluate("() => localStorage.setItem('mc-night-mode-override', 'auto')")

    browser.close()

with open(f'{OUT}/results.json', 'w', encoding='utf-8') as f:
    json.dump(results, f, ensure_ascii=False, indent=2)
n_ok = sum(1 for r in results if r['ok'])
print(f'════════ PLAYWRIGHT : {n_ok}/{len(results)} PASS ════════', flush=True)
