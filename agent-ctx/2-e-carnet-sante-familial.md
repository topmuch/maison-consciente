# Task 2-e — Carnet santé familial : profils par membre, vaccins, documents partagés

## Statut : TERMINÉ

## Fichiers créés

| Fichier | Description |
|---|---|
| `src/app/api/health-profile/route.ts` | GET ?memberId= (profil + documents sans binaire) / GET (résumé foyer : membres ± profil, docs count, prochain vaccin) / PUT upsert (validation zod, membre vérifié dans le foyer, allergies/conditions JSON stringifiés) |
| `src/app/api/health-documents/route.ts` | GET ?profileId= (liste métadonnées) / POST (HealthDocument d'abord → MediaItem `sante-doc-<docId>`, 5 Mo max, MIME pdf/jpeg/png/webp, cleanup si échec MediaItem) / DELETE (doc + MediaItem) |
| `src/app/api/health-documents/file/route.ts` | GET ?id= binaire AUTHENTIFIÉ (scoping foyer, Buffer base64, Content-Type correct, Content-Disposition inline avec nom propre dérivé du titre + extension, Cache-Control private no-store) |
| `src/components/family/health-book.tsx` | Onglet Santé page Famille : cartes par membre (badges groupe sanguin, allergies, docs, prochain vaccin) + détail (profil, rappels vaccins/medicaments, documents ouvrir/supprimer/ajouter) |

## Fichiers modifiés

| Fichier | Changements |
|---|---|
| `src/lib/reminder-utils.ts` | Convention **"everyN"** : type `RecurrenceRule` étendu, `isValidEveryNDays` (1-3650), `EVERY_N_DAYS_MIN/MAX`, `computeNextFire(triggerAt, rule, everyNDays?)` → base + N jours via `setDate` (fuseau sûr, heure locale préservée), `computeNextStrict(..., everyNDays?)` (throw explicite si règle invalide) |
| `src/lib/reminder-scheduler.ts` | Changement MINIMAL : branche everyN avant la branche récurrente existante — avance de `everyNDays` jours ; repli sur la branche historique sinon ; ponctuel inchangé. Import `isValidEveryNDays` |
| `src/app/api/reminders/route.ts` | POST : `memberId` (validé dans le foyer), types `vaccine`/`checkup`, `everyNDays` (1-3650) ⇒ `isRecurring:true` + `recurrenceRule:"everyN"` ; refus everyN sans everyNDays ; GET inclut `member {id,name,avatarColor}` |
| `src/app/api/reminders/[id]/route.ts` | PATCH : `memberId` (validation foyer), `everyNDays` (basculule everyN / sortie de règle si null), types étendus, `computeNextStrict` avec everyNDays sur réactivation/maj ; DELETE inchangé |
| `src/actions/health-actions.ts` | `ReminderRecord` + everyNDays/memberId/memberName/memberAvatarColor ; getReminders (filtre memberId, include member) ; createReminder/updateReminder avec validation membre + convention everyN ; types santé validés |
| `src/components/maison/health-panel.tsx` | Sélecteur de membre (avatars initiales colorées, « Santé de » + nom), onglets Rappels/Profil santé/Documents, création de rappel : select membre, types vaccin/consultation, champ « tous les N jours » conditionnel vaccin, texte annoncé « Vaccin d'Awa — rappel DTCoq » ; profil : groupe sanguin (8 groupes), chips allergies/maladies chroniques, médecin + téléphone cliquable (tel:), mutuelle, notes → PUT ; documents : upload base64 client 5 Mo, liste `max-h-96 overflow-y-auto`, badge expiration ambré/rouge, ouverture authentifiée (blob), suppression confirmée |
| `src/app/dashboard/family/page.tsx` | Édition minimale : import + `<HealthBook />` après la grille des membres (avant Quick Actions) ; SUPPRESSION des 2 directives eslint-disable devenues inutiles (lignes 290/644) — l'erreur lint préexistante est corrigée |

## Points d'attention pour les agents suivants

- **`@/core/db` + `requireRole` + `authErrorResponse`** : les nouvelles routes suivent le même pattern que `/api/reminders` (session via cookie `mc-session` ou header `x-session-id`).
- **MediaItem de nom réservé `sante-doc-<docId>`** : le binaire n'est JAMAIS servi via `/api/media` (public) mais par `/api/health-documents/file` (authentifié). Ne pas exposer ces MediaItem via d'autres routes publiques.
- **Convention everyN** : toute écriture d'un Reminder avec `recurrenceRule:"everyN"` DOIT avoir `everyNDays` (int 1-3650). Le scheduler ferme en ponctuel si la donnée manque (défensive).
- Le texte des notifications de rappel cible le membre via le champ `text` du Reminder lui-même (construit côté UI/à la création) — notification-engine.ts NON touché.
- Portails QR : non modifiés (hors périmètre).

## Résultats de tests (curl, session analyse.recon@maellis.test)

- login → 200 ; POST family-members « Awa » (Child) → 201, memberId `6f1f0383-…`
- PUT health-profile {O+, allergies:[arachide], …} → 200 ; GET relecture → JSON intact (`"allergies":["arachide"]`)
- POST reminders {type:vaccine, memberId, everyNDays:180} → 201, `recurrenceRule:"everyN"`, `nextFireAt = triggerAt` (1re occurrence)
- PATCH triggerAt -400 j → rattrapage everyN : avancé de 3×180 j → +140,0 j exactement dans le futur
- GET /api/reminders → le rappel apparaît avec memberId/everyNDays/member
- POST health-documents (PDF minimal 587 o) → 201 + métadonnées ; MediaItem `sante-doc-<docId>` vérifié en base
- GET file avec cookie → 200 `application/pdf` 587 o, `inline; filename="Carnet%20de%20vaccination%20Awa.pdf"` ; sans cookie → 401 ; id inexistant → 404
- MIME video/mp4 → 415 ; memberId inexistant → 400 ; everyN sans everyNDays → 400
- DELETE → 200 ; GET file ensuite → 404 ; pas de MediaItem orphelin (vérifié en base)
- Scheduler tick réel : nextFireAt forcé -60 s → avancé de 180 j (2026-12-22 → 2027-06-20) + notification écrite « Vaccin d'Awa — rappel DTCoq »
- GET /dashboard/family avec cookie → 200 (HealthBook rendu, « Carnet santé familial » dans le HTML) ; sans cookie → 307
- `bunx tsc --noEmit` → 0 erreur ; lint sur tous mes fichiers → CLEAN (les erreurs restantes du projet sont préexistantes et hors périmètre : apps-grid, scan-session, use-shop-realtime)
