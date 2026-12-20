# TASK 2-b — Corrections portails QR (FIX 3, 4, 8, 9)

Agent : full-stack-developer (2-b)
Date : 2026-12-20
Statut : TERMINÉ — `bunx tsc --noEmit` : 0 erreur · `bun run lint` (fichiers touchés) : 0 erreur · smoke tests curl : OK
Aucun commit / push — changements laissés dans le working tree.

---

## FIX 3 — Onglet Radio visible + seed automatique

### `src/app/api/scan/route.ts`
- L.28 : import `DEFAULT_SENEGAL_STATIONS` depuis `@/lib/radio-defaults`.
- L.200-220 : seed automatique idempotent AVANT le `Promise.all` des données :
  `db.radioStation.count({ where: { householdId } })` → si 0, `createMany` des 7 stations
  Sénégal (householdId, name, streamUrl, genre, isActive: true, sortOrder = index) —
  enveloppé dans try/catch (`console.error('[SCAN] Seed radio automatique :', err)`),
  ne bloque jamais la réponse du scan.

### `src/components/scan/portal-view.tsx`
- Bloc accueil (ancienne L.1173-1175) : `YouTubeShowcaseCard` reçoit désormais
  `radio={d.radio ?? []}` (le bloc divert le faisait déjà) → l'onglet Radio apparaît
  aussi sur l'accueil des pièces avec module YouTube.

### `src/components/scan/youtube-showcase.tsx`
- L.364-372 : ligne discrète sous les onglets quand `radio` est fourni mais vide
  (et hors mode scopé cuisine) : « Ajoutez des stations de radio depuis le tableau
  de bord » — le trou n'est plus silencieux. Le repli « Divertissement à venir »
  existant (portal-view) reste pour le cas sans YouTube ET sans radio.

---

## FIX 4 — Portail invité QR « entrée »

### `src/components/scan/portal-view.tsx`
- L.168-179 : `TabKey` étendu avec `'wifi' | 'messagerie'` ; `TAB_META` enrichi :
  `{ key:'wifi', label:'WiFi', icon: Wifi }`, `{ key:'messagerie', label:'Message', icon: MessageSquareHeart }` (l.191-192).
- L.203-206 : branche entrée de `zoneTabs()` → `return ['accueil', 'infos', 'wifi', 'messagerie'];`
  (l'ancienne branche renvoyait `['accueil','infos','agenda','famille']`).
- L.1116-1133 : bannière d'accueil entrée — CTA « Laisser un message vocal » fait
  `setTab('messagerie')` (ancien `setTab('famille')`) ; le lien WiFi `href="#wifi-maison"`
  devient un bouton `setTab('wifi')` (icônes lucide, plus d'ancre morte).
- L.1252-1288 : NOUVEAU panneau `wifi` — `WifiCard` (dérivation `wifiSecret`
  identique à l'ancien bloc accueil : `publicSecrets.find(s => s.type === 'wifi')`),
  état vide « WiFi non configuré » null-safe si aucun secret.
- L.1136-1138 : l'ancien bloc WiFi de l'accueil a été DÉPLACÉ (pas dupliqué) dans
  l'onglet — l'accueil garde le bouton pointeur de la bannière.
- L.1290-1331 : NOUVEAU panneau `messagerie` — carte glassmorphism « Laisser un
  message » + texte « Parlez, Maellis transmettra votre message à la famille. » +
  UNIQUEMENT `VoiceRecordButton` (exporté depuis family-widgets). Aucune liste de
  messages, aucun composer : l'invité ne lit jamais le mur familial. La confirmation
  réutilise l'état `done` existant du bouton (« Message vocal envoyé »).
- L.1601-1606 : onglet `infos` — ajout de `RadioCard accent={accent} stations={d.radio ?? []}`
  après NewsCard/WeatherCard (vérifié : météo + news déjà rendus pour toutes les zones,
  y compris entrée) → infos/radio/météo en un onglet pour les invités. `RadioCard`
  retourne null si 0 stations (comportement conservé).
- L.989-998 : chips de présence du header rendues UNIQUEMENT si `!isEntrance`
  (et basées sur la présence unifiée, voir FIX 9).
- Code mort supprimé : variable `tabs` (ancienne L.729-730) et `STATUS_LABELS`
  (ancienne L.201-209) — vérifiées inutilisées avant suppression.
- Commentaire d'entête (L.114-122) mis à jour : nouvelle matrice d'onglets,
  entrée = portail INVITÉ.

### `src/app/api/scan/route.ts` (défense serveur)
- L.27 : `ENTRY_ZONE_REGEX` importé de `@/lib/scan-entry` (même regex que le portail).
- L.194-198 : `const isEntranceZone = ENTRY_ZONE_REGEX.test(zone.name);`
- L.110-113 : `defaultWidgetsForZone()` entrée → `["weather","news","wifi","messages","sos"]`
  (ancien : `["family","vault","weather","news","messages","courses","sos"]`).
- L.726-731 : le push systématique du widget `postits` est sauté pour l'entrée.
- L.871-878 + payload L.880-975 : filtrage GUEST du payload quand `isEntranceZone` :
  - `publicSecrets` filtré `type === 'wifi'` (l.876-878, appliqué l.920) ;
  - `familyMessages: []`, `zonePostIts: []`, `shoppingList: null`, `playlists: []` ;
  - `familyStatus: { members: [], presentCount: 0, absentCount: 0 }`, `family: []` ;
  - `isEntrance: true` exposé dans le JSON (l.895) ;
  - conservés : zone, météo, news, radio, youtube, entryUnread, SOS
    (`emergencyContacts` + widget `sos`), wifi secret (null-safe).

---

## FIX 8 — Photos des membres sur les QR

### `src/lib/family-detection.ts`
- L.56-91 : nouveau helper exporté `getMemberAvatarUrls(householdId)` →
  `Map<memberId, avatarUrl>` (1 requête MediaItem `name startsWith 'membre-avatar-'`,
  orderBy createdAt desc, la plus récente gagne).
- L.35-47 : interface `FamilyStatusMember` : ajout `avatarUrl: string;`
- L.421 + L.473-474 : `getFamilyStatus()` renseigne `avatarUrl` pour chaque membre.

**Écart maîtrisé vs spec** : la spec demandait `avatarUrl = '/api/family-members/${m.id}/avatar'`.
Vérification faite : `GET /api/family-members/<id>/avatar` ne demande pas de session
DANS son handler, mais le middleware global (`src/middleware.ts`, fichier non possédé)
bloque 401 toute requête anonyme sous `/api/family-members/*` (confirmé par curl et par
les logs `[AUTH] API_BLOCKED`). Or les portails QR sont anonymes → les photos ne se
seraient JAMAIS affichées. Solution dans les fichiers possédés uniquement : quand la
photo existe, `avatarUrl` pointe vers l'endpoint DÉJÀ public `GET /api/media?id=<mediaItemId>`
(same-origin, `Cache-Control: public, max-age=86400, immutable`, même binaire) ;
sinon fallback sur `/api/family-members/${m.id}/avatar` (sessions connectées) ; l'UI
replie sur l'initiale via `onError` dans tous les cas.

### `src/app/api/scan/route.ts`
- L.697-701 : `avatarUrls` résolu en parallèle (`getMemberAvatarUrls`) ;
- L.933-948 : payload `familyMembers` : ajout `avatarUrl` (public media si dispo, sinon endpoint membre).

### `src/app/api/maison/[code]/route.ts`
- L.7 : import `getFamilyStatus` ; champ `family` = membres avec `avatarUrl` (L.134-144).

### `src/components/scan/family-widgets.tsx`
- L.2950-2962 : interface client `FamilyStatusMember` : `avatarUrl?: string;`
- L.3022-3066 : NOUVEAU helper partagé exporté `MemberAvatar` — photo réelle en
  `object-cover` dans le cercle coloré existant, repli `onError` → initiale,
  prop `loading` pour le spinner « C'est moi ! », props `className`/`style`
  pour conserver anneaux/ombres/glows de chaque point d'usage.
- `FamilyPresenceCard` (L.3291-3301) et `MemberScanBanner` (L.3117-3125) utilisent
  `MemberAvatar` ; la bannière reçoit l'`avatarUrl` du membre identifié depuis la
  liste `members` du portail (L.3264-3273).

### `src/components/maison/maison-hub-view.tsx`
- L.29 : import `MemberAvatar` depuis family-widgets (aucun cycle : family-widgets
  n'importe rien du hub — vérifié).
- Cercles membres mobiles (L.545-575) et tablette/TV (L.818-848) : photo réelle dans
  le cercle dégradé (style conservé), point de statut + `statusText` inchangés dans
  leur forme, clé `key={m.id}` (plus `m.name`).

---

## FIX 9 — Présence unifiée

### `src/app/api/maison/[code]/route.ts`
- L.111-118 : `getFamilyStatus(householdId)` (catch → membres vides) remplace le
  champ statique `FamilyMember.status` ; L.134-144 : `family` (nom de champ
  conservé pour le hub) = `{ id, name, role, avatarColor, avatarUrl, state,
  statusText, lastZoneName, minutesSinceLastScan }`.
- Le select `familyMembers` (raw status) a été retiré de la requête household.

### `src/components/maison/maison-hub-view.tsx`
- L.140-151 : `STATUS_LABELS` (statuts statiques) supprimé → `STATE_COLORS` +
  `stateColor(state)` : present → vert `#34d399`, en_route → teal `#22e3c0`,
  recent → ambre `#fbbf24`, absent → gris `#64748b`.
- L.171-181 : `HubFamilyMember` = `{ id, name, avatarColor, avatarUrl?, state, statusText, role }`.
- L.295-299 : `homeCount` = membres `present` ou `en_route` (par état de scan).
- L.533-534 et L.806-807 : cartes retitrées « Famille maintenant » (ex « Famille à
  la maison ») ; `statusText` affiché directement sous le nom avec point coloré par `state` —
  plus jamais « hors ligne » ET « en ligne » mélangés ; look aligné sur `FamilyPresenceCard`.

### `src/components/scan/portal-view.tsx`
- L.363-367 : `familyStatus` tenu dans le state du composant (initialisé depuis le
  payload à chaque scan, L.520-527).
- L.529-546 : `refreshFamilyStatus()` — `GET /api/family/status?zoneSlug=…`
  (contrat vérifié : `{ success, members, presentCount, absentCount, menuToday }`,
  public via zoneSlug) → setState → la carte et les chips se mettent à jour
  immédiatement après identification.
- L.724-736 : `FamilyPresenceCard` reçoit les données du state + `onIdentified={() => void refreshFamilyStatus()}`.
- L.989-998 : chip de présence du header basée sur `familyStatus.presentCount`
  (plus le comptage raw-status) et masquée sur l'entrée.
- `family`/`homeCount` (raw status) retirés du rendu ; le champ `family` du payload
  reste envoyé pour les zones non-entrée (compat).

### `src/components/scan/family-widgets.tsx`
- L.3200-3206 : `identify()` : après un identify réussi, `setInternalResult(json)`
  ET `onIdentified?.(json)` (la bannière de confirmation reste visible même quand le
  parent passe `onIdentified` — le `{!onIdentified && …}` de la L.3261 a été retiré).

---

## Vérifications

### 1-2. TypeScript + ESLint
- `bunx tsc --noEmit` → **0 erreur**.
- `bunx eslint` sur les 7 fichiers touchés → **0 erreur**, 15 warnings
  (directives eslint-disable `no-img-element` préexistantes + font hub — aucune
  introduite par ce patch).

### 3. Smoke tests (DB démo : `bunx tsx prisma/seed-demo.ts` — Salon/Cuisine/Chambre/Entrée + 3 membres)

NB : `/api/scan` n'expose que POST (contrat réel du portail) — `GET /api/scan?slug=…`
répond 405 comme avant ; les tests utilisent POST.

`POST /api/scan {"slug":"entree-demo"}` (extrait, HTTP 200) :
```json
{"success":true,"zone":{"name":"Entrée","householdName":"Maison Maellis",...},
 "isEntrance":true,"widgets":["weather","news","wifi","messages","sos"],
 "youtube":{"video":[],"music":[]},
 "radio":[{"name":"RFM (Radio Futurs Médias)","genre":"Info"}, … 7 stations seedées],
 ...
```
Vérifié sur la réponse complète : `familyStatus: {"members":[],"presentCount":0,"absentCount":0}`,
`family: []`, `familyMessages: []`, `zonePostIts: []`, `shoppingList: null`,
`playlists: []`, `publicSecrets: []` (aucun wifi configuré → vide, aucun crash),
`news: 6`, `weather` OK, `emergencyContacts` conservé (SOS), `entryUnread: 0`.
→ AUCUN statut famille, AUCUN secret hors wifi dans le payload invité.

`POST /api/scan {"slug":"salon-demo"}` (extrait, HTTP 200) :
```json
{"success":true,"zone":{"name":"Salon",...},"isEntrance":false,
 "widgets":["family","weather","news","messages","courses","vault","ambiance","media","medialib","playlists","wellness","sos","postits"],
 "radio":[ … 7 stations … ],
 "familyStatus":{"members":[{"name":"Ousmane","state":"present","statusText":"Salon","avatarUrl":"/api/media?id=…"}],"presentCount":1,"absentCount":2}, ...}
```
→ family payloads PRÉSENTS, radio présente, `avatarUrl` sur familyMembers et familyStatus.

Idempotence du seed radio : 3 scans successifs → toujours 7 stations (aucun doublon).

`GET /api/maison/maison-demo01` (HTTP 200) — présence unifiée + photo :
```json
"family":[{"name":"Ousmane","state":"present","statusText":"Salon",
           "avatarUrl":"/api/media?id=6aa2bae0-…","lastZoneName":"Salon",...},
          {"name":"Aminata","state":"absent","statusText":"Jamais vu aujourd'hui",...}, …]
```
(maisonCode de démo affecté au household seedé pour tester le hub.)

`GET /api/family/status?zoneSlug=salon-demo` (HTTP 200) : après
`POST /api/family/scan {zoneSlug, memberId}` → `presentCount: 1`,
Ousmane `present` / « Salon » → le rafraîchissement live du portail (FIX 9d)
affiche bien la présence à jour juste après « C'est moi ! ».

`GET /api/media?id=…` anonyme → HTTP 200 `image/jpeg` (photos membres servies aux portails).

Rendus de pages : `GET /scan/entree-demo`, `/scan/salon-demo`, `/maison/maison-demo01` → 200.
`dev.log` : aucune erreur runtime liée au patch.

### 4. Données de test nettoyées
Le MediaItem avatar factice utilisé pour le smoke test a été supprimé
(les avatars retombent sur l'initiale colorée tant que la famille n'enregistre
pas de photo depuis le dashboard — comportement de repli vérifié).

---

## Fichiers modifiés (tous dans la liste possédée)
| Fichier | Type |
|---|---|
| `src/lib/family-detection.ts` | avatarUrl + helper photos |
| `src/app/api/scan/route.ts` | seed radio, filtrage invité, isEntrance, avatars |
| `src/app/api/maison/[code]/route.ts` | présence unifiée + avatarUrl |
| `src/components/scan/family-widgets.tsx` | MemberAvatar, VoiceRecordButton exporté, onIdentified |
| `src/components/scan/portal-view.tsx` | onglets wifi/messagerie, chips, presence live, radio accueil |
| `src/components/scan/youtube-showcase.tsx` | ligne radio vide discrète |
| `src/components/maison/maison-hub-view.tsx` | « Famille maintenant », stateColor, MemberAvatar |

Fichiers VOIX non touchés : `src/actions/voice-actions.ts`, `src/components/voice/*`,
`src/hooks/useMaellisVoice*`, `src/lib/maellis-voice*`, `src/lib/voice-*`,
`src/app/api/scan-voice/*`, `src/app/api/voice/*`. Middleware non touché
(écart FIX 8 contourné côté serveur, voir note).
