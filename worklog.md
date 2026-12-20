---
Task ID: 1
Agent: Main Agent (Self-Critique & Verification)
Task: Verify all landing pages and auth page use the new light Maellis design. Check dev logs, run lint, read every file.

Work Log:
- Read dev.log (last 100 lines) — ALL pages compile successfully, 0 errors
- Ran `bun run lint` — 0 errors, 0 warnings
- Read ALL page files on disk and verified their actual content:
  - `/` (page.tsx) — ✅ Light Maellis design with SiteNavbar, SiteFooter, Hero, DualAudience, Features, etc.
  - `/about` (page.tsx) — ✅ Light design: bg-background, amber accents, SiteNavbar, SiteFooter
  - `/pricing` (page.tsx) — ✅ Light design: amber/emerald accents, full pricing table, SiteNavbar, SiteFooter
  - `/contact` (page.tsx) — ✅ Light design: contact form, amber accents, SiteNavbar, SiteFooter
  - `/demo` (page.tsx) — ✅ Light design: bg-background, SiteNavbar, DemoSelection
  - `/connexion` (page.tsx) → AuthPage — ✅ Light design: amber gradients, warm bg-muted/50
  - `/legal/privacy` (page.tsx) — ✅ Light design: RGPD content, amber accents, SiteNavbar, SiteFooter
  - DemoSelection.tsx — ✅ Light: from-slate-50 via-white to-amber-50/50, white cards
  - DemoParticulier.tsx — ✅ Light: from-slate-50 via-white to-indigo-50
  - DemoAirbnb.tsx — ✅ Light: from-slate-50 via-white to-amber-50
  - SiteNavbar.tsx — ✅ Light: bg-background/80 backdrop-blur-md, amber logo
  - SiteFooter.tsx — ✅ Dark footer on light page (standard SaaS pattern)
  - ThemeToggle.tsx — ✅ Fixed: useSyncExternalStore pattern (no hydration warning)
- Checked CSS theme: :root has light values (--background: oklch(0.985...), --foreground: oklch(0.15...))
- Checked Providers: defaultTheme="light"
- Checked html: color-scheme: light (default)

Stage Summary:
- ALL 12+ files verified — every page uses the new light Maellis amber/gold SaaS design
- Zero compilation errors in dev logs
- Zero lint errors
- Theme defaults to light mode
- The design was correctly implemented in the previous session

═══════════════════════════════════════════════════════
SESSION — QR Femme de ménage + déplacement Santé/Activités
═══════════════════════════════════════════════════════
Date: 2026-12-20

Réalisé :
1. README.md racine créé (concept, fonctionnalités, QR Femme, démarrage, structure, API, démo).
2. ⭐ QR FEMME DE MÉNAGE :
   - Prisma : models HousekeeperConfig + HousekeeperLog (relations Household, db push OK).
   - API dashboard /api/housekeeper/config (GET/POST/PUT, session requise, activation 1-clic préremplie).
   - API publique /api/housekeeper/portal (GET état du jour + POST actions : arrival, departure, task, departure_task, supply→liste de courses + WhatsApp pré-rempli, issue photo+note, done photos).
   - Page publique /menage/[slug] mobile-first : pointage Arrivée/Départ horodaté, bandeau Consigne du jour + bouton Écouter (speechSynthesis), checklists par zone (Entrée/Salon, Chambre, Salle de bain, Cuisine) grosses cases + progression, Produits/matériel/sécurité (emplacements, fiches produits, code couleur chiffons), Stocks 1-clic, Signaler un problème (photo capture + note), Ménage terminé (1-2 photos), Contact WhatsApp/appel + checklist départ.
   - Dashboard Zones & QR : nouvel onglet « QRCode Femme » (housekeeper-panel.tsx) — QR + URL + PNG, contact/alertes WhatsApp, consignes du jour, checklists par zone, fiches produits (+image), codes couleur, stocks, consignes de départ, historique (pointages/alertes/anomalies avec photos).
   - middleware : /api/housekeeper ajouté aux routes API publiques (portail par slug ; config reste protégée par session).
   - scripts/seed-housekeeper-demo.ts (données démo, slug menage-demo).
3. DÉPLACEMENT Santé & Activités (ex-Paramètres → Module maison) :
   - src/components/maison/health-panel.tsx + activities-panel.tsx (extraits des anciennes pages, adaptés en sections).
   - maison-modules.tsx : sections Santé + Activités ajoutées (#module-sante, #module-activites).
   - settings/page.tsx : liens retirés ; anciennes /dashboard/settings/health et /activities → redirection vers /dashboard?view=maison.
4. QR SALON : onglets Santé + Activités ajoutés sous Messages (zoneTabs) ; payload /api/scan enrichi (health: rappels non notifiés/récurrents ; activities: partenaires d'abord) — masqués au portail invité entrée.
5. BUGS PRÉEXISTANTS CORRIGÉS :
   - life-widgets importait Shell non exporté (exporté depuis portal-widgets) → /scan 500.
   - activities-panel householdId codé en dur « demo-household » → session réelle (useAuthStore).
   - 'use server' files ré-exportaient des types (admin-api-config, admin-system-config) → Turbopack « X is not defined », Server Actions 404/500, crash OOM en boucle → types déplacés dans admin-api-config-types.ts.
   - typo « appointments » → « rendez-vous » (health-panel).
Vérifications : tsc 0 erreur, ESLint 0 erreur, pages /menage/menage-demo, /scan/salon-demo (onglets Santé/Activités testés au clic), dashboard Zones & QR onglet QRCode Femme + Module maison validés visuellement (captures), API portal testée de bout en bout (arrival/task/supply/issue/done/departure + état du jour).
