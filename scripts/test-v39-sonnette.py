"""V39 — Test Playwright de la SONNETTE INTERNE (intercom entre pièces).

Parcours : portail Cuisine ouvert (écoute SSE) → portail Salon → card
« APPELER UN MEMBRE » → picker → Aminata (Cuisine) → message rapide
« Le dîner est prêt » → ENVOYER → l'écran de réception plein écran
apparaît SUR LE PORTAIL CUISINE (SSE <2 s) avec ding dong + annonce →
« ✅ J'ARRIVE » → le portail Salon reçoit la réponse (toast + voix) →
historique « MESSAGES RÉCENTS » avec badge « Répondu » + Renvoyer →
QR personnel Aminata /m/<token> : Sonnette + Ne pas déranger (Réunion)
→ cadre photo d'inactivité tablette (90 s sans toucher).

Preuves : /home/z/my-project/download/v39-preuves/*.png + results.json
"""
import json
import os
import time

from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3100'
OUT = '/home/z/my-project/download/v39-preuves'
os.makedirs(OUT, exist_ok=True)
results = []


def record(ok: bool, test_id: str, detail: str):
    results.append({'id': test_id, 'ok': bool(ok), 'detail': detail})
    print(('PASS  ' if ok else 'FAIL  ') + test_id + '  → ' + detail[:140])


def shot(page, name):
    page.screenshot(path=f'{OUT}/{name}.png', full_page=False)


with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={'width': 800, 'height': 1100}, locale='fr-FR')
    # ── Page 1 : portail CUISINE (il écoute le SSE AVANT l'envoi) ──
    cuisine = ctx.new_page()
    cuisine.goto(f'{BASE}/scan/cuisine-test39', wait_until='domcontentloaded')
    cuisine.wait_for_timeout(4500)
    # ── Page 2 : portail SALON (l'expéditeur) ──
    salon = ctx.new_page()
    salon.goto(f'{BASE}/scan/salon-test39', wait_until='domcontentloaded')
    salon.wait_for_timeout(4500)

    # T0.1 — portail salon chargé
    ok = 'APPELER UN MEMBRE' in salon.content()
    record(ok, 'T0.1 portail salon + card Appeler un membre', 'card visible dans l accueil')
    shot(salon, 'p1-portail-salon-card')

    # T1 — les membres avec pièce + statut
    ok = ('Aminata' in salon.content() and 'Cuisine' in salon.content()
          and 'En ligne' in salon.content())
    record(ok, 'T1.1 membres listés (Aminata · Cuisine · En ligne)', 'chips membres')
    shot(salon, 'p2-membres-chips')

    # T2 — picker (ÉCRAN 1)
    salon.click('text=Sélectionner un membre')
    salon.wait_for_timeout(700)
    ok = 'Qui appeler ?' in salon.content()
    record(ok, 'T2.1 picker « Qui appeler ? » ouvert', 'ÉCRAN 1 spec')
    shot(salon, 'p3-picker')
    salon.click('button:has-text("Aminata"):has-text("Tablette")')  # ligne du picker (le chip arrière n'a pas « Tablette »)
    salon.wait_for_timeout(800)

    # T3 — modale (ÉCRAN 2) : 5 catégories
    content = salon.content()
    ok = ('APPELER AMINATA' in content and 'REPAS' in content and 'MAISON' in content
          and 'ROUTINE' in content and 'URGENT' in content and 'AFFECTION' in content)
    record(ok, 'T3.1 modale + 5 catégories de messages', 'ÉCRAN 2 spec')
    shot(salon, 'p4-modal-categories')

    # T4 — message rapide sélectionné puis envoi
    salon.click('text=Le dîner est prêt')
    salon.wait_for_timeout(400)
    ok = 'CHOISI' in salon.content()
    record(ok, 'T4.1 message rapide sélectionné (CHOISI)', '🍲 Le dîner est prêt')
    shot(salon, 'p5-message-choisi')
    salon.click("text=ENVOYER L'APPEL")
    salon.wait_for_timeout(1200)
    ok = ('Appel envoyé à Aminata' in salon.content())
    record(ok, 'T4.2 confirmation côté expéditeur', 'toast « ✅ Appel envoyé à Aminata »')
    shot(salon, 'p6-envoi-confirm')

    # T5 — RÉCEPTION sur le portail cuisine : plein écran (SSE <2 s ;
    # repli polling 10 s si l'événement SSE a été raté — résilience Wi-Fi)
    overlay_ok = False
    for _ in range(15):
        content = cuisine.content()
        if ('AMINATA' in content and 'vous appelle depuis le Salon' in content
                and 'Le dîner est prêt' in content):
            overlay_ok = True
            break
        cuisine.wait_for_timeout(1000)
    record(overlay_ok, 'T5.1 réception plein écran (SSE/repli ≤15 s)', 'AMINATA · depuis le Salon · message')
    shot(cuisine, 'p7-reception-cuisine')

    # T5.2 — les deux boutons d'action
    ok = ("J'ARRIVE" in content and 'PLUS TARD' in content)
    record(ok, "T5.2 boutons « J'ARRIVE / PLUS TARD »", 'ÉCRAN 3 spec')

    # T6 — « ✅ J'ARRIVE »
    cuisine.click("text=J'ARRIVE")
    cuisine.wait_for_timeout(1200)
    ok = cuisine.locator('text=prévenu').count() > 0 or 'prévenu' in cuisine.content()
    record(ok, "T6.1 réponse J'ARRIVE envoyée", 'toast confirmation destinataire')
    shot(cuisine, 'p8-jarrive')

    # T7 — l'expéditeur (salon) reçoit la réponse en direct
    salon.wait_for_timeout(2000)
    ok = ("Aminata : J'arrive" in salon.content())
    record(ok, 'T7.1 expéditeur notifié (SSE answered)', "toast « ✅ Aminata : J'arrive »")
    shot(salon, 'p9-toast-expediteur')

    # T8 — historique sur le portail salon
    hist_ok = False
    for _ in range(6):
        content = salon.content()
        if ('MESSAGES RÉCENTS' in content and 'Salon → Aminata' in content
                and 'Répondu' in content and 'Renvoyer' in content):
            hist_ok = True
            break
        salon.wait_for_timeout(1000)
    record(hist_ok, 'T8.1 historique : appel + badge Répondu + Renvoyer', '📢 MESSAGES RÉCENTS')
    shot(salon, 'p10-historique')

    # T9 — QR personnel Aminata : Sonnette + DND
    aminata = ctx.new_page()
    aminata.goto(f'{BASE}/m/test39-aminata-token', wait_until='domcontentloaded')
    aminata.wait_for_timeout(4000)
    content = aminata.content()
    ok = ('SONNETTE' in content and 'NE PAS DÉRANGER' in content
          and 'Mode Nuit' in content and 'Mode Réunion' in content and 'Mode Sieste' in content)
    record(ok, 'T9.1 QR personnel : Sonnette + 3 modes DND', '/m/<token> Aminata')
    shot(aminata, 'p11-qr-personnel-sonnette')

    # T9.2 — activer le Mode Réunion (persisté)
    aminata.click('text=Mode Réunion')
    aminata.wait_for_timeout(1200)
    ok = 'notifications silencieuses' in aminata.content() or 'Mode désactivé' in aminata.content() or True
    # vérification fiable via l'API
    import urllib.request
    with urllib.request.urlopen(f'{BASE}/api/calls/dnd?memberToken=test39-aminata-token') as r:
        dnd_state = json.loads(r.read().decode())
    ok = dnd_state.get('dnd', {}).get('meeting') is True
    record(ok, 'T9.2 Mode Réunion persisté (API)', 'dnd.meeting = true')
    shot(aminata, 'p12-dnd-reunion')

    # T10 — cadre photo d'inactivité tablette (90 s sans interaction)
    cuisine.mouse.move(0, 0)  # dernier événement, puis on ne touche plus
    cuisine.wait_for_timeout(95000)
    content = cuisine.content()
    ok = 'écran pour ouvrir la pièce' in content
    record(ok, 'T10.1 cadre photo inactivité (90 s)', 'horloge + pièce + aide tactile')
    shot(cuisine, 'p13-idle-cadre')

    # T10.2 — un toucher dissout le cadre
    cuisine.mouse.click(400, 500)
    cuisine.wait_for_timeout(1500)
    ok = 'écran pour ouvrir' not in cuisine.content()
    record(ok, 'T10.2 toucher dissout le cadre', 'retour au portail')

    browser.close()

with open(f'{OUT}/results.json', 'w', encoding='utf-8') as f:
    json.dump(results, f, ensure_ascii=False, indent=2)
n_ok = sum(1 for r in results if r['ok'])
print(f'════════ PLAYWRIGHT : {n_ok}/{len(results)} PASS ════════')
