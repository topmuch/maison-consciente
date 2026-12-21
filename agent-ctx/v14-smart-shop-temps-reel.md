# V14 — SMART SHOP TEMPS RÉEL : SYNCHRO FOYER, SONS, HISTORIQUE, TICKET PNG

## Demande
Améliorer le Smart Shop sans casser l'existant : (1) synchro temps réel entre
dashboard et PWA /shop, (2) feedback sonore généré (Web Audio), (3) scanner
connecté au dashboard, (4) historique détaillé, (5) notifications « X a ajouté Y »,
(6) fix du bug NaN% de la légende, (7) bonus UX (confettis, badge listes,
slide-in, recherche, WhatsApp, ticket PNG).

## Décisions d'architecture
- **SSE au lieu de Socket.io** : le repo a déjà un bus SSE par foyer
  (`src/lib/sse.ts`, `SSEManager`, `/api/smart-shop/sse`) et tourne en
  standalone Next.js sous Coolify (docker-entrypoint). Socket.io exigerait un
  serveur custom = risque de casser le déploiement fraîchement réparé (78db3d5).
  SSE = zéro dépendance, reconnexion native, <500 ms constaté.
- **Sons** : extension de `src/lib/ambient-sounds.ts` (moteur existant) avec
  `playShopSfx('ding'|'bip'|'error'|'fanfare'|'pop'|'ticket')` + vibration.
  Toggle indépendant activé par défaut (`mc-shop-sfx`), suit le volume maître.
- **Notifications** : locales (toasts sonner + Notification API) via
  `src/lib/shop-notifications.ts` avec heures silencieuses 22h–7h + réglages
  persistés. FCM/OneSignal reste branchable plus tard (CSP déjà prête).
- **Confettis** : canvas maison (`src/lib/confetti.ts`), pas de nouvelle dépendance.
- **Ticket PNG** : canvas maison (`src/lib/ticket-receipt.ts`), pas de jsPDF.
- **FCFA partout côté dashboard** : `centsToFcfa()` ajouté au store ; budget,
  listes, prix, stats et tooltip du camembert en F. Le toggle F/€ du mode
  courses est conservé.

## Nouveaux fichiers
- `src/hooks/use-shop-realtime.ts` — EventSource + statut (connecting/online/
  reconnecting/offline) + toast de reconnexion + rattrapage + ownUserId (/me)
- `src/components/smart-shop/shop-history.tsx` — panneau Historique (timeline
  dépliable + récurrents avec ajout 1-tap + stats mensuelles Δ vs mois dernier)
- `src/lib/confetti.ts`, `src/lib/ticket-receipt.ts`,
  `src/lib/shop-notifications.ts`, `src/lib/shop-offline-queue.ts`

## Serveur (routes)
- `/api/smart-shop` : tous les broadcasts `smart-shop-update` enrichis
  (item complet, byUserId, byName, spentCents) sur add/update/toggle/delete/
  create/complete/archive/delete-list/recipe-inject + **nouvelles actions** :
  - `scan-item` : produit déjà en liste → coche auto (+ PurchaseHistory),
    sinon ajout auto ; émet `item-scanned` (mode added/checked/already)
  - `get-history` : timeline par jour + stats mensuelles (total, listes,
    articles, produit le + cher, Δ% vs mois dernier) + récurrents (fuzzy dedup)
- `/api/shop-session` close → broadcast `session-closed` (total, magasin, acteur)
- `/api/scan-actions` (QR public) → broadcast `item-added` (Visiteur du QR)
- toggle-item : PurchaseHistory enregistre désormais prix + barcode

## Dashboard (smart-shop.tsx)
- Hook realtime : mises à jour chirurgicales (addItem/updateItemLocal/removeItem)
  sans rechargement, slide-in teal sur ajout distant, point teal sur les cartes
  « Mes Listes » modifiées à distance (<60 s), toasts « X a ajouté/coché… »,
  fanfare + confettis sur `list-completed` distant
- Header : 🟢 En ligne / 🔴 + badge 📴 file hors-ligne + boutons Sons (🔊/🔇),
  WhatsApp (shareListWhatsApp), Historique
- Coche → ding ; 100 % → fanfare + confettis + modal « 🎉 Courses terminées ! »
  avec Clôturer/Continuer ; suppression → file d'attente hors-ligne
  (maellis-shop-action-queue, rejeu au retour réseau + à la reconnexion SSE)
- Recherche rapide Ctrl+K/⌘K (insensible casse+accents, filtre groupes)
- Budget/listes/prix/tooltip en FCFA ; prix affiché ×quantité

## ScanSession (/shop + dashboard)
- Sons : bip (produit reconnu), error (inconnu/réseau), pop (ajouts),
  ticket + confettis à la clôture
- Fiche → « Ajouter à la liste » passe par `scan-item` (coche auto si présent)
- Ticket : boutons **Télécharger PNG** (canvas 640px, FCFA) et **WhatsApp**
  (texte wa.me prérempli) ; nom de l'acheteur via /api/auth/me
- Page autonome /shop : `ScanSessionRealtime` — badge « ● temps réel »,
  toasts des actions des autres membres, bip sur scan distant,
  fanfare+confettis sur courses terminées

## Fix NaN%
`category-chart.tsx` : tranches à 0 filtrées, total protégé (>0), état
« Aucune dépense enregistrée ce mois », tooltip en FCFA.

## Tests (scripts/test-smart-shop-v14.sh — 13 étapes, toutes OK)
- seed-admin + login owner + /api/auth/me
- create-list / add-item → **SSE item-added reçu avec item + acteur**
- scan-item absent → mode added ; rescan → mode checked + spentCents
- toggle-item → spentCents recalculé ; complete-list → broadcast
- get-history → timeline/stats/récurrents cohérents (4 100 F, Nutella 3 500 F)
- session open/sync/close → ticket + pantryUpdated:2 + **session-closed reçu**
- get-stats → breakdown propre pour le camembert

## Preuves navigateur (bun run dev, agent-browser, compte démo)
- evidence/v14-dashboard-shop.png — FCFA + légende sans NaN
- evidence/v14-header-temps-reel.png — 🟢 En ligne + WhatsApp/Historique +
  recherche Ctrl+K + toasts d'ajout
- evidence/v14-historique.png — panneau complet (stats, chips, timeline)
- evidence/v14-modal-100.png — confettis + modal 2/2 + Clôturer
- evidence/v14-cloture.png — clôture de liste
- evidence/v14-shop-mobile.png — /shop 375 px avec badge « ● temps réel »

## Limites connues
- Build production Next (turbopack) OOM dans CE bac à sable (137 ×3, même avec
  cap heap) — TypeScript `tsc --noEmit` 0 erreur ; le build réel se fait sur
  Coolify (aucune nouvelle dépendance, config inchangée).
- Notifications système : Notification API locale (app ouverte) ; push FCM
  hors-app nécessiterait des clés Firebase (réglages déjà prévus).
- Récap quotidien 20h par email : non implémenté (nécessite un cron) — les
  réglages de notification sont en place pour l'accueillir.
