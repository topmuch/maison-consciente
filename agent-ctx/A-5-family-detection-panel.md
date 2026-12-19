# Task A-5 — Panneau d'administration "Détection Famille par QR + Menu de la semaine"

## Statut : TERMINÉ

## Fichiers créés / modifiés

| Fichier | Action | Description |
|---|---|---|
| `src/components/dashboard/family-detection-panel.tsx` | CRÉÉ (~1660 lignes) | Composant client `'use client'` exportant `FamilyDetectionPanel()` — panneau à onglets complet |
| `src/app/dashboard/family/page.tsx` | MODIFIÉ (ajout pur, 886 → 890 lignes) | Import + `<FamilyDetectionPanel />` en bas de page, après les sections existantes, avant la fermeture du conteneur principal. AUCUNE logique existante touchée. |

## Onglets livrés

**Onglet 0 (en-tête, hors onglets)** : bouton "Vérifier les alertes maintenant" → `POST /api/alerts/check`. Résultat en liste avec badges "Attention" (orange) / "Urgent" (corail #ff6b4a), badge "X membre(s) vérifié(s)", état vide "Aucune anomalie détectée", bouton fermer animé.

**Onglet 1 — Membres & habitudes** :
- Sélecteur de membre (boutons avatar+nom+role, aria-pressed, ≥44px, membre inactif estompé)
- `GET /api/family/patterns/{memberId}` : résumé des habitudes détectées (retour semaine / week-end, pièces fréquentes en pills, X scans/jour, analyse de Y jours, total scans)
- Bouton "Détecter les habitudes" → re-GET (relance l'analyse serveur) + toast
- Formulaire d'édition : 4 time inputs (retour/départ semaine + week-end) + 4 seuils (lateReturnMin, noScanHours, noCheckInHours, childCheckInBy) → `PATCH /api/family/patterns/{memberId}` avec clamp des valeurs ; bouton "Enregistrer" + feedback inline + toast
- Bloc "QR personnel" : "Afficher le QR" → `GET /api/family/member-qr?memberId=` ; SVG rendu via dangerouslySetInnerHTML dans conteneur blanc arrondi 200×200, token en mono, note d'aide portefeuille, "Régénérer" (`POST /api/family/member-qr`) avec confirmation inline en deux étapes
- Derniers scans : liste compacte `max-h-48 overflow-y-auto scrollbar-luxe`, badges source Avatar/QR perso

**Onglet 2 — Journal d'activité** :
- Filtres : membre (Select), pièce (Select alimenté par `GET /api/zones` → zoneId, échec silencieux), from/to (date inputs natifs)
- `GET /api/family/scans?memberId=&zoneId=&from=&to=&take=50&skip=` — Table shadcn sticky header, avatar coloré, source Avatar/"QR perso", message, date fr-FR, `max-h-96 overflow-y-auto scrollbar-luxe`
- Badge "X scans au total" + pagination "Charger plus" (skip += 50, désactivé en fin de liste)

**Onglet 3 — Statistiques** :
- `GET /api/family/stats?days=30` : 3 cartes KPI (total scans, jours actifs, pièces visitées)
- Tableau temps moyen par pièce (avgMinutesInRoom formaté "12 min" / "1 h 05")
- Heures de pointe en pills horaires triées, pic mis en avant en teal
- Bouton "Rapport hebdomadaire (PDF)" → `window.open('/api/family/report?days=7', '_blank', 'noopener')`

**Onglet 4 — Menu de la semaine** :
- `GET /api/menu/weekly` : grille 7 jours × Midi/Soir, chaque cellule = Input plat + Input time + Input notes (édition locale d'abord, indicateur `*` si dirty)
- "Enregistrer le menu" → `PUT /api/menu/weekly` avec `{ slots: [14 créneaux] }`, dishName vide → `""` (suppression côté serveur), feedback inline + toast
- Indication contextuelle (messages contextuels + commande vocale) + bouton "Menu du jour" → `GET /api/menu/today` affichant le résumé du jour courant

## Contrats d'erreurs
- Helper `apiFetch<T>` centralisé : 401 → `SessionExpiredError` → bannière "Session expirée — reconnectez-vous" avec lien `/connexion` (les onglets sont remplacés par la bannière) ; `success: false` → `ApiError(error)` affiché inline / toast.
- Aucune route serveur créée, aucun Prisma côté client, aucun `'use server'`. Chemins d'API 100% relatifs `/api/...`.

## Style & accessibilité
- Glassmorphism aligné sur la page existante : `backdrop-blur-xl bg-card/60 border-border rounded-2xl`, p-4/p-6, gap-4/gap-6, teal #00e5d0 + corail #ff6b4a (aucun bleu/indigo ajouté).
- framer-motion (fadeUp sur le panneau, slideDown sur blocs animés), toasts sonner (Toaster déjà monté globalement dans Providers).
- Focus visible teal sur tous les inputs (`focus-visible:border-[#00e5d0]/50 focus-visible:ring-[#00e5d0]/20`), aria-labels partout, Labels htmlFor, role="img" sur le QR, aria-pressed sur le sélecteur de membre, touch targets ≥44px, responsive mobile→desktop (TabsList wrap, grilles 1/2/4 colonnes), scrollbar custom `scrollbar-luxe`.

## Validation
- `bun run lint` → **0 erreur, 0 warning** (exit 0).
- `bunx tsc --noEmit` → **aucune erreur** dans les 2 fichiers du task (des erreurs préexistantes non liées subsistent dans d'autres routes API, non touchées).
- dev.log : aucun erreur de compilation liée aux modifications ; `/dashboard/family` répond 307 vers login sans cookie (comportement middleware attendu).
