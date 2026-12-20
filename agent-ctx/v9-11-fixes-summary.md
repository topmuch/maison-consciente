# Session v9 — 11 correctifs (lots 1-3) + preuves navigateur

Date : 2026-12-20 · Statut : codé + testé localement · **NON commité, NON poussé** (attente « pousse »)

## Lot 1 — Vocal (Task 2-a, sous-agent)
1. **Fix 1 — Enregistreur QR entrée** : regex `scan-voice/route.ts:29` accepte désormais `;codecs=opus` (`(codecs=[A-Za-z0-9,.-]+;)?` + mp3/aac) ; normalisation mime client (`blob.type.split(';')[0]`) dans `maellis-voice-overlay.tsx` + `scan-voice-assistant.tsx` ; `no-speech` répétés (×2) basculent vers l'enregistreur au lieu de boucler. Preuve API : mime codecs → plus de 400 « Données invalides ».
2. **Fix 2+5 — TTS + annonce** : `applyResponse` passe par le `speak()` robuste de `lib/maellis-voice` (mute, voix chargées, dedupe, watchdog) ; annonce « Bonjour/Bonsoir ! Je suis Maellis… » au montage de l'overlay sur tous les `/scan/*` via `speakOnReady` (retry 1er geste, anti-StrictMode).
3. **Fix 6 — Reconnaissance membres** : `normalizeName` (NFD) + matching bi-directionnel (multi-mots) + surnoms de rôle (maman/papa/grand-mère…) dans `voice-actions.ts` ; extraction 2 mots dans `voice-command-router.ts` ; contexte LLM = présence réelle via `getFamilyStatus` (`api/voice/command`) + consigne « réponds avec les VRAIES positions ». Preuves : « où est léa ? » → « Léa est au salon » ; « où est maman ? » → premier Parent ; « qui est à la maison ? » → présence réelle.

## Lot 2 — Portails (Task 2-b, sous-agent)
4. **Fix 4 — Portail invité entrée** : onglets `accueil · infos · wifi · messagerie` (TabKey + TAB_META + zoneTabs) ; panneau Messagerie = VoiceRecordButton seul (aucun mur familial) ; WiFi dédié ; RadioCard dans Infos ; chips présence masquées ; **serveur** : payload entrée filtré (family/familyStatus/messages/postits/courses/playlists vidés, secrets hors wifi supprimés, `isEntrance:true`, widgets par défaut guest-clean). Preuve API + navigateur (onglets, 4 captures).
5. **Fix 3 — Radio** : seed idempotent des 7 stations Sénégal dans `/api/scan` si 0 station ; prop `radio` passée à la carte accueil ; ligne discrète « ajoutez des stations » si vide. Preuve navigateur : onglets `Vidéos | Musique | Radio` + 7 stations + lecture « En lecture… ».
6. **Fix 8 — Photos membres** : `avatarUrl` versionné `?v=<createdAt>` (casse le cache immutable 24 h de /api/media — cause racine du bug prod) ; `null` si pas de photo (pas de requête condamnée sur endpoint auth) ; `MemberAvatar` (img + fallback initiale) dans FamilyPresenceCard/MemberScanBanner/hub. Preuve navigateur : photo rendue pour Ousmane, initiales pour les autres.
7. **Fix 9 — Présence unifiée** : `/api/maison/[code]` alimenté par `getFamilyStatus` (state/statusText/avatarUrl) ; hub retitré « Famille maintenant » avec point coloré par état ; chip portail basé sur `presentCount` ; refresh live `GET /api/family/status?zoneSlug=` après « C'est moi ! » (`onIdentified`). Preuve navigateur : plus aucun « Hors ligne » contradictoire.

## Lot 3 (Task 3, manuel)
8. **Fix 10 — QR personnel** : QR encode désormais `${origin}/m/<token>` (GET+POST `member-qr`) ; nouvelle page `/m/[token]` (choix de pièce → POST `/api/family/scan` → écran succès + lien portail) ; nouveau endpoint public `GET /api/family/scan-zones?token=` ; parsing token tolérant (brut / `MQLS:` / UUID) dans `family/scan` ; middleware : `scan-zones` public. Preuve navigateur : Bonjour Léa → Salon → « Bienvenue Léa ! ».
9. **Fix 7 — Mode d'emploi TV** : `CastTvModal` affiche le QR Mode TV (endpoint `/api/qrcode/tv` enfin branché) + étapes 1-2-3 (app Internet → URL/QR → plein écran) ; événement `maellis-tv-cast` (overlay) → **auto-ouverture** de la modale sur « lance la playlist X » ; messages voix mis à jour. Preuve navigateur : modale avec QR + étapes.
   ⚠️ UPnP/DLNA : impossible depuis Coolify cloud (SSDP ne traverse pas Internet) — option on-premise uniquement, documentée.
10. **Fix 11 — Volume musique** : `sound-bed.tsx` BASE_GAIN 0.05 → **0.18**, DUCK 0.012 → 0.045 (ratio conservé).

## Vérifications globales
- `bunx tsc --noEmit` → 0 erreur · `bun run lint` → 0 erreur (31 warnings préexistants)
- dev.log propre ; hydration warning `<button> imbriqué` transient non bloquant (DOM final valide, préexistant)
- Serveur headless : TTS non audible (voices=0) — vérifié par revue de code + absence d'erreur console
- 13 captures dans `evidence/v9-*.png`

## Fichiers modifiés (19)
api: scan-voice, scan, maison/[code], voice/command, family/member-qr, family/scan, family/scan-zones (nouveau)
components: maellis-voice-overlay, scan-voice-assistant, portal-view, family-widgets, youtube-showcase, maison-hub-view, cast-tv-modal, sound-bed
lib: family-detection, voice-command-router, voice-llm, middleware
pages: m/[token] (nouveau)
