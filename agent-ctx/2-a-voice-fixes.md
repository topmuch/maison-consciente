# Task 2-a — Corrections vocales (4 fixes, fichiers vocaux uniquement)

Portée : exactement les fichiers listés ci-dessous. Aucun commit/push — tout reste dans le
working tree. Note de chemin : `scan-voice-assistant.tsx` vit réellement dans
`src/components/voice/` (pas `src/components/scan/` comme mentionné dans l'énoncé).

## FIX 1 — Enregistreur vocal QR : mime rejeté par le serveur

Cause racine : la regex zod de `/api/scan-voice` exigeait `data:audio/<type>;base64,` et
rejetait la sortie MediaRecorder de Chrome `data:audio/webm;codecs=opus;base64,…` (le
`;codecs=opus` précède `;base64`) → 400 « Données invalides » sur CHAQUE enregistrement
Chrome/Android.

### `src/app/api/scan-voice/route.ts`
- L25-35 : regex serveur → `/^data:audio\/(webm|ogg|mp4|wav|mpeg|mp3|aac);(codecs=[A-Za-z0-9,.-]+;)?base64,[A-Za-z0-9+/=]+$/`
  (groupe codecs optionnel ; mp3/aac ajoutés). Commentaire FR mis à jour + doc d'en-tête L5.

### `src/components/voice/maellis-voice-overlay.tsx` (ceinture et bretelles)
- L388-398 `sendAudioToMaellis()` : FileReader → `rawUrl`, puis
  `const cleanMime = (blob.type || 'audio/webm').split(';')[0]` et reconstruction
  `data:${cleanMime};base64,${rawUrl.slice(rawUrl.indexOf(',') + 1)}` — les paramètres
  codecs sont retirés avant l'envoi. Garde-fou 700 k conservé.

### `src/components/voice/scan-voice-assistant.tsx` (mime uniquement)
- L216-226 `sendAudioToMaellis()` : même normalisation (rawUrl → cleanMime → dataUrl).

### `src/components/voice/maellis-voice-overlay.tsx` — boucle no-speech
- L494-513 `handleSttError()` : suppression du `if (code === 'no-speech') return;` — les
  `no-speech` répétés incrémentent désormais `sttFailCountRef` (seuil 2) → bascule
  automatique en mode enregistreur pour la session. Les codes fatals
  (not-allowed, service-not-allowed, network, audio-capture) conservent la bascule
  immédiate. Commentaires L157-159 mis à jour.

## FIX 2 + 5 — TTS silencieux + annonce absente sur les portails QR

Cause racine : l'annonce d'accueil n'existait que dans `ScanVoiceIntegration`
(`speakOnReady` de la lib) ; les portails `/scan/[slug]` montent `MaellisVoiceOverlay`
qui n'avait AUCUNE parole au montage et utilisait le `speak()` fragile du hook
(cancel+speak même tick, pas d'attente des voix, appel après `await fetch` → bloqué par
iOS Safari).

### `src/components/voice/maellis-voice-overlay.tsx`
- L60 : `import { speak, speakOnReady } from '@/lib/maellis-voice';`
- L337-343 `applyResponse()` : remplacement du `speak` du hook par le `speak()` ROBUSTE
  de la lib (mute localStorage, `ensureVoices()`, dédoublonnage 45 s, chime, watchdog 4 s,
  retour gracieux si speechSynthesis absent — jamais de throw). Le `ttsSupported` du hook
  n'est plus une condition de skip ; deps `useCallback` → `[speak, loadHistory]`.
- L238 : `speak` retiré du destructuring du hook (plus utilisé ici) — la fonction `speak`
  du hook `useMaellisVoice.ts` est CONSERVÉE (consommateurs potentiels), `onError`
  inchangé.
- L168-170 : garde module `let welcomeAnnounced = false` contre le double appel
  StrictMode.
- L708-721 : NOUVEL effet de montage — `speakOnReady()` avec
  « Bonjour ! Je suis Maellis, votre assistant à la maison. Appuyez sur l'orbe ou écrivez-moi. »
  (variante « Bonsoir ! » si heure ≥ 18, même logique que ScanVoiceIntegration). Une seule
  fois par chargement de page ; speakOnReady gère déjà MUTE + rejeu au premier geste ;
  volontairement SANS cleanup d'effet (un cleanup StrictMode tuerait la relance au geste,
  speakOnReady s'auto-nettoie : 60 s max, tentatives bornées).

### `src/hooks/useMaellisVoice.ts`, `src/lib/maellis-voice.ts`
- Aucune modification (helpers existants réutilisés tels quels).

## FIX 6 — L'assistant ne connaît pas les membres

Causes racines : matching `startsWith` sensible aux accents et mono-mot ; contexte LLM
sans aucune donnée de présence ; extraction d'entité mono-mot.

### `src/actions/voice-actions.ts`
- L321-344 : `normalizeName(s)` (trim + lowercase + NFD + strip diacritiques) et table
  `ROLE_NICKNAMES` (alias vocal exact sur la requête normalisée → regex de rôle ;
  rôles DB Parent/Child/Elderly/Other + variantes FR : maman/mère/mom → parent,
  papa/père/dad → parent, enfant/fils/fille → child, grand-mère/mamy/mamie → elderly,
  grand-père/papi → elderly ; PREMIÈRE membre dont le rôle matche).
- L355-371 `handleFamilyWhere()` : ordre de matching —
  1. nom normalisé : égalité OU inclusion dans les deux sens (« léa » ↔ « léa dupont »,
     « jean pierre ») avec plancher 3 lettres contre les faux positifs ;
  2. surnom de rôle via ROLE_NICKNAMES ;
  3. fallback historique `startsWith` (normalisé).
  Les réponses existantes (présent / en_route / absent / erreur) sont inchangées.

### `src/lib/voice-command-router.ts` (bloc family_where UNIQUEMENT)
- L69-75 `extractEntities` : noms multi-mots
  `([a-zéèêàâîôûç'’-]+(?:\s+[a-zéèêàâîôûç'’-]+)?)\s*\??` (2 mots max, « ? » final
  consommé). Les patterns d'intent ne changent pas ; « où est le menu » → memberName
  « le menu » (accepté : la réponse « Je ne connais pas le menu. Les membres : … » reste
  correcte).

### `src/app/api/voice/command/route.ts`
- L10 : `import { getFamilyStatus } from '@/lib/family-detection';`
- L76-91 : le contexte LLM remplace le `prisma.familyMember.findMany` brut par
  `getFamilyStatus(householdId)` (Promise.all avec les zones). Chaque entrée `family`
  porte la présence RÉELLE :
  - present  → `${name} (${role}) — à la maison : ${statusText}`
  - en_route → `${name} (${role}) — en route vers la maison`
  - recent   → `${name} (${role}) — vu récemment (${statusText})`
  - absent   → `${name} (${role}) — absent`
  Les zones restent dans `context.rooms`.

### `src/lib/voice-llm.ts`
- L39 : `family_where` → `memberName = le nom du membre tel que prononcé (1-3 mots)`.
- L46 : nouvelle règle — la liste des membres avec leur présence réelle est fournie dans
  le contexte maison (champ "family") ; répondre avec les VRAIES positions, ne jamais
  inventer.

## Vérifications

- `bunx tsc --noEmit` → exit 0, 0 erreur.
- `bunx eslint` sur les 9 fichiers vocaux concernés → 0 erreur ; 1 warning préexistant
  (scan-voice-assistant.tsx:80 « Unused eslint-disable directive » — bloc non touché par
  cette tâche).
- Smoke tests curl (DB vide → validation API uniquement) :
  - `POST /api/scan-voice {"slug":"x","audio":"data:audio/webm;codecs=opus;base64,AAAA"}`
    → HTTP 404 `{"success":false,"error":"QR code non reconnu"}` — la regex mime PASSE
    (le 400 « Données invalides » est éliminé).
  - `POST /api/scan-voice {"slug":"x","audio":"data:audio/webm;base64,AAAA"}`
    → HTTP 404 « QR code non reconnu » (toujours valide).
  - Négatif : `data:video/mp4;base64,AAAA` → HTTP 400 « Données invalides » (la
    validation rejette toujours les types invalides) ; `{}` sans slug → 400.
  - Test node des regex : extraction « Où est Jean Pierre ? » → "Jean Pierre",
    « où est léa ? » → "léa", « où est » → aucune entité ; regex serveur accepte
    codecs=opus / mp4a.40.2, rejette video/mp4.
- `GET /scan/x` → HTTP 200 (compile Turbopack OK du portail qui monte l'overlay) ;
  `dev.log` : aucune erreur de compilation/runtime liée aux changements.
- Non commit, non push — changes laissés dans le working tree.

## Fichiers non touchés (malgré le voisinage)
`portal-view.tsx`, `family-widgets.tsx`, `family-detection.ts`, `voice-actions.ts`
(hors bloc family_where/Matching), le reste du routeur vocal, le hook, la lib vocale.
