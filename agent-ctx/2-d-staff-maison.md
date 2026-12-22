# TÂCHE 2-d — STAFF MAISON : badge QR personnel, photos avant/après, notes de performance mensuelles

Agent : 2-d (full-stack developer) · Statut : TERMINÉ · Date : 2026-12-22

## Périmètre

Produit « Maellis », foyer de test `analyse.recon@maellis.test` (config ménage `menage-566a9ba219`).
Aucune modification du schéma Prisma (modèles `HousekeeperStaff`, `HousekeeperReview`, `HousekeeperLog.staffId` utilisés tels quels). Pas de `db:push`, pas de build, pas de git push.

## Fichiers créés

| Fichier | Contenu |
|---|---|
| `src/lib/housekeeper-staff.ts` | Helpers partagés : `HOUSEKEEPER_ROLES` + labels FR, `newBadgeToken()` (« HKST-<uuid> »), `resolveStaffByToken()` (badge actif + scoping foyer), `activeStaffList()`, `cleanPhotoList()` (dataURL `data:image/`, max 4), `publicOrigin()` (x-forwarded-host → NEXT_PUBLIC_APP_URL → origine, même logique que member-qr), `staffBadgeUrl()` (`<origine>/menage/<slug>?staff=<token>`), `PERIOD_MONTH_RE` + `currentPeriodMonth()`, `score1to5()`, sérialisations staff/review |
| `src/app/api/housekeeper/staff/route.ts` | GET liste (avec état badge actif/révoqué + stats `daysWorked30d` / `lastVisit` calculées sur les logs `arrival`, grouping par jour local) + POST création |
| `src/app/api/housekeeper/staff/[id]/route.ts` | PATCH `{action:"update"\|"revoke"\|"reactivate"\|"regenerate"}` + DELETE (logs → `staffId=null` via SetNull, reviews en cascade), scoping `householdId` strict sur chaque opération |
| `src/app/api/housekeeper/reviews/route.ts` | GET (avec `staffId` → note du mois + stats auto `daysWorked`/`tasksDone`/`issues`/`arrivalDays`/`photoCount` calculées depuis les logs du mois ; sans `staffId` → toutes les notes du foyer avec noms) + PUT upsert (`@@unique staffId+periodMonth`) |

## Fichiers modifiés

| Fichier | Modifications |
|---|---|
| `src/app/api/housekeeper/config/route.ts` | GET renvoie désormais aussi `staff[]` (avec `badgeToken` pour l'affichage QR du panneau) et `reviews[]` (avec `staffName`/`staffRole`) ; les logs incluent `staffId`. Schéma de réponse strictement additif, POST/PUT inchangés |
| `src/app/api/housekeeper/portal/route.ts` | **GET** : paramètre `?staff=<badgeToken>` → valide le staff (actif + foyer) et renvoie `staff:{id,name,role}` ; invalide → `staff:null` ; foyer avec staff actifs non identifié → `staffRequired:true` + `staffList:[{id,name,role,badgeToken}]` ; aucun staff actif → `staffRequired:false` (rétrocompatible). `today` inclut `zonePhotos[]` dérivées des logs photo. **POST** : `staffToken` optionnel sur TOUTES les actions (arrival/departure/task/supply/issue/done/departure_task) → `staffId` + `payload.staffName` posés si badge valide ; idempotence de l'arrivée par staff quand un badge est fourni (globale sinon) ; nouvelles actions `photo_before`/`photo_after` `{zone, photos[]}` → log type `photo_before`/`photo_after`, payload `{zone, phase:"avant"\|"apres", photos[], staffName?}` (mêmes garde-fous : `data:image/`, max 4, corps ≤ 12 Mo) ; nouvelle action `identify_staff` `{staffToken}` → validation + `staff:{id,name,role}` (404 si badge invalide/révoqué) |
| `src/app/menage/[slug]/page.tsx` | Lecture `?staff=` au chargement (priorité URL > localStorage `maellis_hk_staff_<slug>`) + mémorisation ; écran « Qui êtes-vous ? » plein écran (cartes initiale colorée + rôle, palette violet/teal/ambre/rose, aucune couleur bleue) ; bandeau « Vous êtes identifié(e) comme Fatou » avec bouton discret « Ce n'est pas vous ? » ; boutons photo « Avant »/« Après » dans chaque zone de la checklist (pipeline `compressPhoto` ~900px JPEG 0.7 réutilisé, compteur de photos du jour par zone/phase) ; `staffToken` joint automatiquement à chaque POST ; salutation personnalisée au nom du staff identifié |
| `src/components/zones/housekeeper-panel.tsx` | Onglets internes **Consignes / Personnels / Présences & Notes** (contenu existant intégralement conservé dans l'onglet Consignes). Personnels : formulaire de création (nom, téléphone, rôle en select), carte par staff avec badge QR (`react-qr-code`, valeur `<origine>/menage/<slug>?staff=<token>`), export PNG canvas 960 px, « Copier le lien », boutons Révoquer/Réactiver/Régénérer, édition inline (nom/téléphone/rôle), suppression avec confirmation en 2 temps, stats 30 j. Présences & Notes : sélecteurs staff + mois (`input type="month"` + flèches précédent/suivant), 4 cartes de stats auto, liste des jours de présence, éditeur de note (étoiles 1-5 globale/ponctualité/qualité + commentaire, upsert via PUT), journal filtré par staff (`max-h-96 overflow-y-auto`), liste « Toutes les notes du foyer » |
| `src/components/housekeeper/housekeeper-journal.tsx` | Nouveaux types `photo_before`/`photo_after` (« Photos avant — Salon », miniatures cliquables identiques aux photos existantes, icônes Camera/Images, couleurs violet `#a78bfa` / teal `#22e3c0`) ; préfixe `payload.staffName` sur toutes les lignes (« Fatou — Chambre ✓ · Balayer », « Fatou est arrivé(e) à 09:15 ») ; `HousekeeperJournalLog.staffId` optionnel ajouté |

## Contrats d'API

### GET /api/housekeeper/staff (auth session, 401 sinon)
```json
{ "success": true, "roles": ["menage","cuisine","jardin","gardien","autre"], "roleLabels": {...},
  "staff": [{ "id", "name", "phone", "role", "roleLabel", "badgeToken", "isActive",
              "stats": { "daysWorked30d": 1, "lastVisit": "ISO|null" } }] }
```

### POST /api/housekeeper/staff `{name, phone?, role?}` → 201
`{ "success": true, "staff": { id, name, phone, role, roleLabel, badgeToken: "HKST-…", isActive } }`
Erreurs : 400 nom vide/`>80` car., rôle inconnu → fallback `menage` (POST) / 400 (PATCH).

### PATCH /api/housekeeper/staff/[id]
- `{action:"update", name?, phone?, role?}` → fiche mise à jour
- `{action:"revoke"}` → `isActive:false` (badge immédiatement invalide au portail)
- `{action:"reactivate"}` → `isActive:true`
- `{action:"regenerate"}` → nouveau `badgeToken`
- DELETE → `{success:true, deletedId}` (404 si inconnu/autre foyer)

### GET /api/housekeeper/reviews?staffId=&periodMonth=YYYY-MM
`{ success, review: {...}|null, auto: { daysWorked, tasksDone, issues, arrivalDays:["YYYY-MM-DD"], photoCount }, periodMonth }`
Sans `staffId` → `{ success, reviews:[{...,staffName,staffRole}] }` (max 200, tri mois desc).

### PUT /api/housekeeper/reviews `{staffId, periodMonth, rating 1-5, punctuality?, quality?, comment?}`
Upsert sur `@@unique(staffId, periodMonth)` ; validations : rating entier 1-5 requis, ponctualité/qualité null ou 1-5, `periodMonth` `/^\d{4}-(0[1-9]|1[0-2])$/`, commentaire ≤ 1000 car.

### GET /api/housekeeper/portal?slug=…[&staff=HKST-…]
`{ success, householdName, config, today(+zonePhotos), staff: {id,name,role}|null, staffRequired: bool, staffList: [{id,name,role,badgeToken}] }`
Logique : badge valide → identifié (`staffRequired:false`) ; badge absent/invalide + staff actifs → `staffRequired:true` + liste (badgeToken inclus pour permettre l'identification par carte via `identify_staff`) ; aucun staff actif → `staffRequired:false`, portail inchangé.

### POST /api/housekeeper/portal `{slug, action, staffToken?, …}`
- Actions existantes : `arrival` (idempotence par staff si badge), `departure`, `task`, `departure_task`, `supply`, `issue`, `done` — toutes attribuent `staffId` + `payload.staffName` si badge valide, sinon `staffId:null` comme avant.
- `identify_staff` `{staffToken}` → `{success:true, staff:{id,name,role}}` | 404 `{success:false, error:"Badge invalide ou révoqué", staff:null}`.
- `photo_before`/`photo_after` `{zone, photos[]}` → 201-style `{success:true, at, phase, zone}` ; 400 « Zone requise » / « Photo requise » ; garde-fous photos identiques aux actions existantes (dataURL `data:image/`, max 4, corps ≤ 12 Mo → 413).

## Résultats des tests (curl, exacts)

| # | Test | Résultat |
|---|---|---|
| 1 | POST login | `HTTP 200`, sessionId OK |
| 2 | POST staff « Fatou » (menage) | `201` → id `9d8ac4f3-…`, badgeToken `HKST-82b816ea-3448-4724-b87b-787c2618f8b8` |
| 2b | POST staff « Moussa » (jardin) | `201` → id `63f72da9-…`, badgeToken `HKST-abfe10a0-…` |
| 3 | GET staff | liste complète avec `stats:{daysWorked30d, lastVisit}` (après pointages : 1 jour / dernière visite du jour) |
| 4 | GET config | `staff[]` (2) + `reviews[]` présents, logs avec `staffId` |
| 5a | GET portal sans staff | `staff:null, staffRequired:true, staffList:[Fatou, Moussa]` |
| 5b | GET portal `?staff=<token valide>` | `staff:{id,name,role}`, `staffRequired:false` |
| 5c | GET portal `?staff=HKST-bidon` | `staff:null, staffRequired:true` |
| 6 | POST arrival avec staffToken Fatou | `{success:true,at:…}` ; 2e appel → même `at` (idempotence par staff) ; arrivée Moussa → log distinct |
| 6d | Vérif base (GET config) | `arrival | staffId:63f72da9… | staffName:Moussa` et `arrival | staffId:9d8ac4f3… | staffName:Fatou` |
| 7a-b | POST photo_before / photo_after (JPEG 1x1 réel généré via PIL) | `{success:true, phase:"avant"/"apres", zone:"entrée_salon"}` |
| 7c | photo sans zone | `400 {"error":"Zone requise"}` |
| 7d | photo URL (non dataURL) | `400 {"error":"Photo requise"}` |
| 7e | Vérif base | `photo_before | zone:entrée_salon | phase:avant | photos:1 | staffName:Fatou` (idem après) |
| 7f | GET portal today | `zonePhotos:[{zone,phase:"avant",photos:[…]}]` dérivé des logs |
| 8a | GET reviews stats auto | `{daysWorked:1, tasksDone:0, issues:0, arrivalDays:["2026-12-22"], photoCount:2}` |
| 9a | PUT note 4/5/5 | `201-style` upsert, id `dea8776d-…` |
| 9b | re-PUT 5/5/4 | **même id** `dea8776d-…` (pas de doublon), valeurs mises à jour |
| 9c | GET toutes les notes | 1 note, `staffName:"Fatou"` |
| 10a | PATCH revoke Fatou | `isActive:false` |
| 10b | portal avec badge révoqué | `staff:null`, `staffRequired:true`, staffList = [Moussa] |
| 10c | identify_staff badge révoqué | `HTTP 404 {"error":"Badge invalide ou révoqué","staff":null}` |
| 10d-e | reactivate + regenerate | nouveau token `HKST-2bbd09cd-ed5a-4885-beda-46760e7e8847` ≠ ancien |
| 10f-g | PATCH update + action inconnue | update OK ; `400 {"error":"Action inconnue"}` |
| 11 | identify_staff badge valide | `{success:true, staff:{id,name:"Fatou",role:"menage"}}` |
| 12 | POST task avec staffToken | `staffId` + `payload.staffName:"Fatou"` posés en base |
| 13 | DELETE staff temporaire (avec note liée) | note cascade-supprimée, logs historiques conservés ; DELETE inexistant → 404 |
| 14 | Action sans staffToken | `success:true`, log avec `staffId:null` / sans `staffName` (comportement legacy) |
| 15 | GET /menage/menage-566a9ba219 | `HTTP 200` |
| 17 | departure + supply avec badge | OK, logs signés |
| 18 | **Rétrocompat** : 2 staff révoqués → GET portal | `staff:null, staffRequired:false, staffList:[]` → **identique au comportement d'un foyer sans staff** |
| 19 | Réactivation | `staffRequired:true` + liste restaurée |
| 21 | GET staff sans cookie | `HTTP 401 {"error":"Non autorisé"}` |
| 22-23 | PUT rating 9 / mois 2026-99 | `400` « Note globale requise » / « Mois invalide » |

`tsc --noEmit` : 0 erreur sur mes fichiers (seules 4 erreurs préexistantes hors périmètre dans `src/app/api/reminders/[id]/route.ts`, déjà présentes avant cette tâche). `eslint` sur mes 9 fichiers : **0 erreur, 0 warning**.

Incidents : le dev server était tombé en cours de session (processus mort, port 3000 non écouté) — relancé une seule fois en arrière-plan via `bun run dev` (setsid) pour permettre les tests ; aucun redémarrage pendant les tests, hot-reload a compilé les nouvelles routes proprement. Note : le premier POST staff a renvoyé 404 car le fichier `staff/route.ts` n'avait pas été écrit (mkdir postérieur) — corrigé immédiatement.

## Rétrocompatibilité vérifiée

- Foyer SANS staff (ou staff tous révoqués, cf. test 18) : GET portal renvoie `staffRequired:false, staffList:[]`, `staff:null` — la page portail se rend exactement comme avant, aucun écran « Qui êtes-vous ? ».
- Actions POST sans `staffToken` : log avec `staffId:null` et payload sans `staffName` — journal et dashboard inchangés.
- GET config : champs `config`, `logs`, clés de réponse inchangées ; `staff`, `reviews` et `logs[].staffId` purement additifs (le QR salon « Infos ménage » consomme `logs[]` via le même composant HousekeeperJournal et reste compatible).
- Idempotence arrivée : sans badge → contrôle global inchangé ; avec badge → contrôle par staff (amélioration nécessaire au multi-personnel).

## Points ouverts

1. `staffList` inclut le `badgeToken` de chaque membre : nécessaire pour que l'écran « Qui êtes-vous ? » fonctionne via l'action `identify_staff {staffToken}` spécifiée. Le modèle de menace reste « accès physique au QR » (comme le portail lui-même) ; si l'équipe préfère, on peut passer à `identify_staff {staffId}` et retirer les tokens de la liste.
2. Ponctualité automatique non calculée : il faudrait une heure d'arrivée convenue par staff/config (champ inexistant) — la note de ponctualité reste une saisie manuelle 1-5.
3. Le genre dans le journal est neutre (« est arrivé(e) ») — le modèle ne portant pas de civilité.
4. Photos avant/après : un bouton = une photo (pipeline existant réutilisé, plusieurs clics possibles, compteur affiché). Le payload accepte jusqu'à 4 photos par log si d'autres clients en envoient plusieurs.
5. Erreurs TS préexistantes dans `src/app/api/reminders/[id]/route.ts` (hors périmètre, signalées à l'agent responsable).
