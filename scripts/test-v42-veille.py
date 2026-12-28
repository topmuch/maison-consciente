#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════
# TEST E2E V42 — ÉCRAN DE VEILLE PREMIUM (tablette Maellis)
# Parcours réel sur /scan/<slug> : veille après inactivité,
# 9 zones, mode nuit, portrait, intégration sonnette interne.
# PRÉ-REQUIS : lancer seed-test-v42.cjs + seed-weather-cache-v42.cjs
# juste avant (le test consomme l'appel seedé et le remet à lu).
# ═══════════════════════════════════════════════════════════════
import json, time, sys, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3100"
STATE = json.loads(Path("/home/z/my-project/scripts/v42-seed-state.json").read_text())
HH = STATE["householdId"]
SALON = STATE["zones"]["salon"]
EVID = Path("/home/z/my-project/maison-consciente/evidence/v42-veille-premium")
EVID.mkdir(parents=True, exist_ok=True)

results = []
def check(label, cond, detail=""):
    results.append({"test": label, "pass": bool(cond), "detail": detail})
    print(("PASS | " if cond else "FAIL | ") + label + (f" — {detail}" if (detail and not cond) else ""))
    return bool(cond)

def wait_idle(page, timeout=30000):
    page.wait_for_selector(".idle-screen", timeout=timeout)

def api_call(payload: dict) -> dict:
    req = urllib.request.Request(
        f"{BASE}/api/calls", data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())

# L'appel seedé (run précédent ?) passe à « lu » : contextes stables.
try:
    api_call({"memberToken": "test39-ousmane-token", "action": "later",
              "callId": STATE["pendingCallId"]})
except Exception as e:
    print(f"(appel seedé déjà traité — {e})")

with sync_playwright() as pw:
    browser = pw.chromium.launch(args=["--use-fake-ui-for-media-stream"])

    # ═══════════ CONTEXTE A — JOUR, PAYSAGE (sans appel en cours) ═══════════
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, locale="fr-FR")
    page = ctx.new_page()
    t0 = time.time()
    page.goto(f"{BASE}/scan/{SALON}?idle=4", wait_until="domcontentloaded")
    wait_idle(page)
    time.sleep(2.5)  # fondu d'entrée 0.6 s + stagger widgets terminés

    # Zone 1 — sidebar pièces réelles + pièce active
    nav_items = page.locator(".idle-nav-item")
    check("Z1 sidebar — ≥5 pièces du foyer", nav_items.count() >= 5, f"count={nav_items.count()}")
    check("Z1 sidebar — pièce active = Salon (glow)", page.locator(".idle-nav-item.active").inner_text().strip().lower().startswith("salon"))
    check("Z1 sidebar — marque Maellis", page.locator(".idle-nav-brand").inner_text().strip().lower() == "maellis")

    # Zone 2 — horloge
    clock = page.locator(".idle-clock-time").inner_text().strip()
    check("Z2 horloge — HH:mm réel", len(clock) == 5 and clock[2] == ":", clock)
    weekday_style = page.evaluate("getComputedStyle(document.querySelector('.idle-clock-weekday')).textTransform")
    check("Z2 horloge — jour de la semaine en majuscules (CSS)", weekday_style == "uppercase", weekday_style)

    # Zone 3 — météo (cache Dakar seedé)
    weather_txt = page.locator(".idle-weather").inner_text()
    check("Z3 météo — température affichée (28°)", "28°" in weather_txt)
    check("Z3 météo — humidité", "Humidité" in weather_txt)
    check("Z3 météo — coucher du soleil", "Coucher" in weather_txt)

    # Zone 4 — présences réelles
    pres_txt = page.locator(".idle-presence").inner_text()
    check("Z4 présences — Ousmane présent", "Ousmane" in pres_txt)
    check("Z4 présences — Aminata présente", "Aminata" in pres_txt)
    check("Z4 présences — depuis HH:mm", "depuis" in pres_txt)

    # Zone 5 — menu du jour
    menu_txt = page.locator(".idle-menu").inner_text()
    check("Z5 menu — Thieboudienne (dîner)", "Thieboudienne" in menu_txt)
    check("Z5 menu — note chef réelle", "Cuisiné par Aminata" in menu_txt)
    check("Z5 menu — 2 repas", "Déjeuner" in menu_txt and "Dîner" in menu_txt)

    # Zone 6 — prochain RDV (Appointment avec lieu)
    ev_txt = page.locator(".idle-event").inner_text()
    check("Z6 RDV — Dentiste Léa", "Dentiste Léa" in ev_txt)
    check("Z6 RDV — lieu réel", "Dr. Ndiaye" in ev_txt)
    check("Z6 RDV — countdown teal", "Dans" in ev_txt)

    # Zone 7 — frigo
    fr_txt = page.locator(".idle-fridge").inner_text()
    check("Z7 frigo — poulet expire aujourd'hui", "Poulet frais" in fr_txt and "Expire aujourd" in fr_txt)
    check("Z7 frigo — produits frais", "produits frais" in fr_txt)

    # Zone 8 — orbe vocal (nom réel de l'assistant)
    orb_txt = page.locator(".idle-orb-label").inner_text().lower()
    check("Z8 orbe — « Hey <assistant> » (nom réel du foyer)", "hey " in orb_txt and "dites" in orb_txt, orb_txt)

    # Zone 9 — pas d'appel en attente ici (le seedé est lu) → badge absent
    check("Z9 badge — absent quand aucun appel en attente", page.locator(".idle-pending").count() == 0)

    page.screenshot(path=str(EVID / "p1-veille-premium-jour.png"))
    print(f"      capture p1 ({time.time()-t0:.1f}s)")

    # ═══ INTÉGRATION SONNETTE : appel créé PENDANT la veille (SSE) ═══
    sent = api_call({
        "zoneSlug": STATE["zones"]["cuisine"], "action": "send",
        "toMemberId": STATE["members"]["ousmane"], "kind": "quick",
        "categoryId": "repas", "messageId": "dinner_ready",
    })
    check("INT appel envoyé depuis la Cuisine (API réelle)", sent.get("success") is True, str(sent)[:120])

    try:
        page.wait_for_selector("text=J'ARRIVE", timeout=20000)
        check("INT veille→appel — dissolution + overlay plein écran (SSE)", True)
        time.sleep(0.8)
        page.screenshot(path=str(EVID / "p5-transition-vers-appel.png"))
    except Exception as e:
        check("INT veille→appel — dissolution + overlay plein écran (SSE)", False, str(e)[:120])

    # Auto-fermeture 60 s SANS réponse → l'appel reste « sent » → badge stable
    print("      attente auto-fermeture 60 s de l'overlay…")
    try:
        page.wait_for_selector(".idle-screen", timeout=90000)
        check("INT appel→veille — retour automatique de la veille", True)
        page.wait_for_selector(".idle-pending", timeout=15000)
        check("Z9 badge — « 1 appel en attente » après auto-fermeture",
              "1 appel en attente" in page.locator(".idle-pending").inner_text())
        time.sleep(1.5)
        page.screenshot(path=str(EVID / "p4-badge-appels-attente.png"))
    except Exception as e:
        check("INT appel→veille — retour automatique + badge", False, str(e)[:120])

    # L'appel de test passe à « lu » (les contextes suivants restent stables)
    api_call({"memberToken": "test39-ousmane-token", "action": "later",
              "callId": sent["callId"]})
    ctx.close()

    # ═══════════ CONTEXTE B — MODE NUIT (override localStorage) ═══════════
    ctx_n = browser.new_context(viewport={"width": 1280, "height": 800}, locale="fr-FR")
    page_n = ctx_n.new_page()
    page_n.add_init_script("localStorage.setItem('mc-night-mode-override','night')")
    page_n.goto(f"{BASE}/scan/{SALON}?idle=4", wait_until="domcontentloaded")
    wait_idle(page_n)
    time.sleep(2.5)  # animations fadeInUp + slideshow figé
    check("NUIT html.night-mode posé", page_n.evaluate("document.documentElement.classList.contains('night-mode')"))
    clock_color = page_n.evaluate("getComputedStyle(document.querySelector('.idle-clock-time')).color")
    check("NUIT horloge ambre #FFB347", "rgb(255, 179, 71)" in clock_color, clock_color)
    widget_op = page_n.evaluate("getComputedStyle(document.querySelector('.idle-weather')).opacity")
    check("NUIT widgets adoucis (opacity 0.7)", widget_op == "0.7", widget_op)
    screen_filter = page_n.evaluate("getComputedStyle(document.querySelector('.idle-screen')).filter")
    check("NUIT luminosité réduite (brightness 0.2)", "0.2" in screen_filter, screen_filter)
    page_n.screenshot(path=str(EVID / "p2-veille-mode-nuit.png"))
    ctx_n.close()

    # ═══════════ CONTEXTE C — PORTRAIT 800×1100 ═══════════
    ctx_p = browser.new_context(viewport={"width": 800, "height": 1100}, locale="fr-FR")
    page_p = ctx_p.new_page()
    page_p.goto(f"{BASE}/scan/{SALON}?idle=4", wait_until="domcontentloaded")
    wait_idle(page_p)
    time.sleep(2.5)
    check("PORTRAIT classe idle-portrait", page_p.evaluate("document.querySelector('.idle-screen').classList.contains('idle-portrait')"))
    grid_cols = page_p.evaluate("getComputedStyle(document.querySelector('.idle-portrait-grid')).gridTemplateColumns.split(' ').length")
    check("PORTRAIT grille 2 colonnes", grid_cols == 2, f"cols={grid_cols}")
    sidebar_w = page_p.evaluate("document.querySelector('.idle-sidebar').offsetWidth")
    check("PORTRAIT sidebar réduite (64 px)", sidebar_w == 64, f"width={sidebar_w}")
    page_p.screenshot(path=str(EVID / "p3-veille-portrait.png"))
    ctx_p.close()

    # ═══════════ CONTEXTE D — NAVIGATION SIDEBAR ═══════════
    ctx_d = browser.new_context(viewport={"width": 1280, "height": 800}, locale="fr-FR")
    page_d = ctx_d.new_page()
    page_d.goto(f"{BASE}/scan/{SALON}?idle=4", wait_until="domcontentloaded")
    wait_idle(page_d)
    page_d.locator(".idle-nav-item", has_text="Cuisine").first.click()
    page_d.wait_for_url("**/scan/cuisine-test39*", timeout=15000)
    check("NAV tap sidebar → portail Cuisine", "cuisine-test39" in page_d.url, page_d.url)
    ctx_d.close()
    browser.close()

passed = sum(1 for r in results if r["pass"])
failed = len(results) - passed
(EVID / "results.json").write_text(json.dumps({
    "version": "2.16.1-v42.0", "module": "Écran de veille premium",
    "date": time.strftime("%Y-%m-%d %H:%M:%S"),
    "passed": passed, "failed": failed, "results": results,
}, ensure_ascii=False, indent=2))
print(f"\n════════════════════════════════════")
print(f"RÉSULTAT E2E: {passed} PASS / {failed} FAIL")
sys.exit(0 if failed == 0 else 1)
