# TÂCHE 2-a — Rapport hebdomadaire automatique + 2 corrections latentes

Agent : TÂCHE 2-a (rapport hebdo + corrections emails)
Date : 2026-12-22
Statut : TERMINÉE — tous les tests curl passent, tsc et lint propres sur mon périmètre.

## Fichiers créés
- `src/lib/weekly-report.ts` — sendWeeklySummaries() : parcourt tous les foyers, collecte 7 jours
  (scans, top 3 zones, présences membres, tâches familiales + top contributeur, dépenses Smart Shop
  sessions + listes, QR personnels, HousekeeperLog par type, HouseholdEvent notifiés), construit
  l'email de marque et envoie via scope "weekly". Anti-doublon : marque `emailSettings.lastWeeklyAt`,
  tolérance < 6 jours. Devise : FCFA (XOF) par défaut, EUR supporté par session (format repris de
  Smart Shop : `45 000 F` / `20,00 €`).
- `src/app/api/cron/weekly-report/route.ts` — GET, auth identique à email-summary
  (?secret= vs CRON_SECRET via timingSafeEqual, 500 si CRON_SECRET vide, 401 si mauvais secret).
- `src/app/api/household/email-settings/test/route.ts` — POST, session owner/superadmin requise,
  envoie un email de test réel via sendDirect. Destinataire : body.to → Household.contactEmail →
  settings.email → 1er membre actif avec email. Réponses : 200 {success,to,messageId,source},
  400 explicite (aucun destinataire / serveur non configuré), 502 (échec SMTP explicite), 401/403.

## Fichiers modifiés
- `src/lib/email-template.ts` — ajout export `escapeHtml`, interfaces `WeeklyStat`/`WeeklySection`,
  fonction `weeklyReportContent()` : variante semaine animée (grille de 4 chiffres en évidence or
  #d4a853 + sections à puces losange) et variante « Semaine paisible » élégante si semaine vide.
- `src/lib/household-mailer.ts` — HouseholdEmailSettings + `weeklyReport` (défaut TRUE) et
  `lastWeeklyAt` (null) ; parseEmailSettings/saveHouseholdEmailSettings étendus (round-trip ok) ;
  scope de sendToHouseholdRecipients étendu à `"weekly"` (mêmes destinataires que "summary").
- `src/app/api/household/email-settings/route.ts` — zod `weeklyReport` optional ; GET expose
  weeklyReport + lastWeeklyAt ; PUT l'accepte et le renvoie.
- `src/app/dashboard/settings/emails/page.tsx` — interrupteur « Rapport hebdomadaire (dimanche 19h00) »
  dans la carte Fréquence d'envoi (même style switch cyan que les existants), affiche le dernier
  envoi si présent, persisté dans handleSave.
- `src/app/api/cron/playlists/route.ts` — ajout vérification CRON_SECRET (même pattern safeCompare +
  timingSafeEqual que les autres crons). Le cron externe devra désormais être appelé avec ?secret=.

## Contrats d'API
- GET `/api/cron/weekly-report?secret=<CRON_SECRET>` → 200 `{success, householdsScanned, households,
  emailsSent, skippedDisabled, skippedAlreadySent, errors[], timestamp}` · 401 mauvais secret ·
  500 CRON_SECRET absent. Prévu : dimanche 19h00 (tolérant).
- GET `/api/cron/playlists?secret=...` → 200 `{success, checked, fired[], skipped[], now}` ·
  401 sans/mauvais secret · 500 CRON_SECRET absent.
- GET/PUT `/api/household/email-settings` — nouveau champ `weeklyReport: boolean` (+ `lastWeeklyAt`
  en GET/PUT) ; défaut weeklyReport=true pour les foyers existants (absence de champ = activé).
- POST `/api/household/email-settings/test` — body `{}` ou `{to: string}` → 200/400/502/401/403.

## Tests curl exécutés (résultats)
- CRON_SECRET : absent du .env en début de session (test d'erreur fait : weekly-report et playlists
  renvoyaient 500 `{"error":"CRON_SECRET non configuré"}`, comportement validé). Un autre agent a
  ajouté CRON_SECRET=maellis-cron-secret-2026 au .env en cours de session (visible dans dev.log) —
  je ne l'ai pas ajouté moi-même ; les tests happy-path ont été refaits avec cette valeur :
  - `GET /api/cron/weekly-report?secret=maellis-cron-secret-2026` → **HTTP 200**
    `{"success":true,"householdsScanned":4,"households":0,"emailsSent":0,"skippedDisabled":4,"skippedAlreadySent":0,"errors":[],...}`
  - `?secret=mauvais-secret` → **HTTP 401** `{"error":"Unauthorized"}` · sans secret → 401
  - `GET /api/cron/playlists` sans secret → **HTTP 401** ; avec le bon secret → **HTTP 200**
    `{"success":true,"checked":0,"fired":[],"skipped":[],...}`
- GET `/api/household/email-settings` (cookie session analyse.recon@maellis.test) → weeklyReport=true,
  lastWeeklyAt=null exposés.
- PUT weeklyReport=false → persisté (GET confirme false) ; PUT true → restauré.
- POST `/api/household/email-settings/test` avec cookie → **HTTP 400** explicite
  « Aucune adresse destinataire… » (foyer sans contactEmail) et, avec `{"to":"..."}` → **HTTP 400**
  « Email non configuré… » ; sans cookie → **HTTP 401**. Fini le 404 du bouton de test.
- Pipeline hebdo validé via scripts bun one-off (hors HTTP, aucun fichier de test créé) :
  collectWeek (tous les groupBy Prisma) + template animé + calme rendus ; anti-doublon
  lastWeeklyAt=now → skippedAlreadySent=1 ; lastWeeklyAt=-7j → nouvelle tentative ;
  weeklyReport=false → foyer compté skippedDisabled ; base restaurée (enabled=false,
  weeklyReport=true, lastWeeklyAt=null).
- Page /dashboard/settings/emails → HTTP 200 avec session.

## Points d'attention / ouverts
- Aucun SMTP configuré dans l'environnement (SystemConfig global vide, env SMTP_* vide, aucun foyer
  activé) : l'envoi réel d'un email (branche 502 du test, compteur emailsSent>0) n'est donc pas
  observable ici — le chemin d'échec gracieux est validé.
- Le cron externe des playlists doit être mis à jour pour passer ?secret= (demande explicite du
  propriétaire — il est aujourd'hui appelé sans secret et recevra désormais 401).
- Le serveur dev (OOM-killed ~15:37, hors de ma session) a été relancé avec `bun run dev` (setsid)
  pour exécuter les tests — laissé en fonctionnement, port 3000.
- public/sw.js non touché (réservé à un autre agent). Aucune modification du schéma Prisma, pas de
  db:push, pas de git push.
- Erreurs lint restantes du projet (4 erreurs/17 avertissements) concernent des fichiers d'autres
  agents (use-shop-realtime.ts, apps-grid.tsx, scan-session.tsx…) — hors de mon périmètre.
