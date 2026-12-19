# Maellis — Intégration Famille QR + Orbe Vocal (Prompts 2 & 3)

Documentation d'intégration des modules livrés : détection des membres par QR
(Prompt 2) et commandes vocales musique/films/famille/menu (Prompt 3).

---

## 1. ARCHITECTURE GLOBALE

```
                    ┌─────────────────────────────────────────┐
  Scan QR pièce     │  PORTAIL FAMILIAL /scan/[slug]          │
  ──────────────►   │  • Carte "Famille à la maison"          │
                    │    (anneaux de présence + identification)│
                    │  • Menu du jour                          │
                    │  • Orbe vocal flottant + overlay         │
                    │  • PlaylistsCard (lecteur YouTube)       │
                    │  • AmbianceCard (soundscapes)            │
                    └───────────────┬─────────────────────────┘
                                    │ fetch (relatifs)
        ┌───────────────────────────┼────────────────────────────┐
        ▼                           ▼                            ▼
  POST /api/family/scan     POST /api/voice/command       POST /api/scan
  (identification membre)   (NLU hybride regex → LLM)     (contenu de la pièce)
        │                           │                            │
        ▼                           ▼                            ▼
  ┌──────────────────────────────────────────────────────────────────┐
  │  Prisma / SQLite : MemberScan · WeeklyMenu · FamilyMember        │
  │  (typicalPatterns, alertThresholds, scanQrToken) · VoiceLog ·    │
  │  Playlist/MediaAsset/WatchProgress · Household                   │
  └──────────────────────────────────────────────────────────────────┘
                                    │
                    ┌───────────────┴────────────────┐
                    ▼                                ▼
          CRON /api/cron/family-alerts      Push interne (SSE + push)
          (anomalies + purge RGPD 30 j)     + email (absence > 24 h)
```

### Chaîne NLU vocale (hybride, latence < 1 s sur commandes connues)

1. **Regex** (`src/lib/voice-command-router.ts`) — ~50 intentions françaises,
   extraction d'entités, score de confiance. Utilisée si confiance ≥ 0.45.
2. **LLM OpenRouter** (`src/lib/voice-llm.ts`) — modèle configurable
   (`OPENROUTER_MODEL`, défaut Llama 3.1 8B Instruct), clé
   `OPENROUTER_API_KEY` (variable d'environnement, jamais dans le code).
   Sortie JSON normalisée `{ intent, action, parameters, response }`.
3. **SDK interne** (z-ai-web-dev-sdk) — si OpenRouter indisponible.
4. **Fallback regex complet** — moteur d'apprentissage existant
   (`handleUnknownWithLearning`).

Chaque commande est journalisée dans `VoiceLog` → historique + suggestions.

---

## 2. DONNÉES (schéma Prisma ajouté)

| Modèle | Rôle |
|---|---|
| `MemberScan` | Journal de présence : membre + pièce + source (`avatar`/`qr_personnel`) + message affiché |
| `WeeklyMenu` | Menu de la semaine : `dayOfWeek` (0-6) × `mealType` (lunch/dinner), plat, heure, statut prêt, notes |
| `FamilyMember` (extensions) | `typicalPatterns` (JSON : retours habituels, pièces fréquentes), `alertThresholds` (JSON : seuils d'alerte), `scanQrToken` (QR personnel unique) |

### Valeurs par défaut des seuils (`getThresholds`)
- `lateReturnMin: 120` (minutes après l'heure typique de retour)
- `noScanHours: 3` (heures sans scan pendant la journée)
- `noCheckInHours: 24` (absence → push + email)
- `childCheckInBy: "17:30"` (check-in enfant)

---

## 3. ENDPOINTS API

### Famille (Prompt 2)

| Méthode + route | Accès | Description |
|---|---|---|
| `POST /api/family/scan` | public (zoneSlug) | Identification d'un membre : `{ zoneSlug, memberId \| scanQrToken, source? }` → message contextuel + statut. Anti-spam < 60 s (dédupe). |
| `GET /api/family/status` | public via `?zoneSlug=` ou session | Présence de tous les membres + menu du jour. |
| `GET/PATCH /api/family/patterns/[memberId]` | session | GET : analyse des habitudes (30 jours) + patterns. PATCH : édition manuelle patterns/seuils, `regenerateQr: true` pour régénérer le QR. |
| `GET/POST /api/family/member-qr` | session | QR personnel (SVG) d'un membre ; POST régénère le token. |
| `GET /api/family/scans` | session | Journal filtrable : `memberId, zoneId, from, to, take, skip`. |
| `GET /api/family/stats?days=30` | session | Temps moyen par pièce, heures de pointe, volume. |
| `GET /api/family/report?days=7` | session | Rapport hebdomadaire HTML imprimable (PDF via navigateur). |
| `POST /api/alerts/check` | session ou `?secret=CRON_SECRET` | Vérifie les anomalies du foyer ; `?anonymize=1` purge les scans > 30 j (RGPD). |
| `GET /api/cron/family-alerts?secret=…` | cron | Anomalies de tous les foyers + purge RGPD. Recommandé : toutes les 15 min. |

### Menu de la semaine

| Méthode + route | Accès | Description |
|---|---|---|
| `GET /api/menu/weekly` | session | Grille 7 jours × midi/soir. |
| `PUT /api/menu/weekly` | session | Upsert d'un créneau ou batch `{ slots: [...] }` ; `dishName: ""` supprime. |
| `GET /api/menu/today` | session | Menu du jour (dashboard + vocal). |

### Vocal (Prompt 3)

| Méthode + route | Accès | Description |
|---|---|---|
| `POST /api/voice/command` | session ou zoneSlug | `{ text, zoneSlug? }` → `{ message, actionType, data, intent, engine }` (engine : `regex` / `openrouter` / `interne` / `fallback`). |
| `GET /api/voice/history?zoneSlug=&take=10` | session ou zoneSlug | Dernières commandes (VoiceLog). |
| `POST /api/voice/feedback` | session ou zoneSlug | `{ originalText, correctedText, zoneSlug? }` → re-traitement + journalisation. |
| `POST /api/voice/process` | session | Route historique du dashboard (inchangée, enrichedie par les nouveaux intents). |

---

## 4. INTÉGRATION UI

### Portail scan (`/scan/[slug]`)
- **`FamilyPresenceCard`** (widget `family`, actif dans toutes les pièces) :
  anneaux de présence (teal = présent < 2 h · gris = récent/absent ·
  orange = en route GPS), badge "Il y a X min", identification "C'est moi !"
  (avatar → `POST /api/family/scan`) + bannière de message contextuel.
- **`MenuTodayCard`** (widget `menu`, cuisine) : déjeuner/dîner + badge "Prêt".
- **`MaellisVoiceOverlay`** (`src/components/voice/maellis-voice-overlay.tsx`) :
  orbe flottant (idle corail / écoute teal / réflexion violet / réponse vert),
  overlay avec transcription temps réel, chips de suggestions, historique
  (5 dernières), reformulation, fallback saisie texte si micro indisponible.
  STT/TTS : Web Speech API (Chrome/Edge recommandé).

### Événements lecteur (contrôle vocal du média)
L'overlay dispatche `window` CustomEvent `maellis-media-control` avec
`detail = { action, ... }` consommé par `PlaylistsCard` et `AmbianceCard` :

| action | détail | effet |
|---|---|---|
| `play_playlist` | `playlistId` | ouvre le lecteur plein écran sur le 1er média (reprise WatchProgress) |
| `pause` / `resume` | — | postMessage YouTube `pauseVideo` / `playVideo` |
| `stop` | — | pause + fermeture du lecteur |
| `next` / `prev` | — | média adjacent de la playlist en cours |
| `shuffle` | — | média aléatoire de la playlist en cours (ou 1re playlist) |
| `volume` | `level: 0-100` | postMessage `setVolume` |
| `seek` | `direction: forward/back/restart`, `seconds` | postMessage `seekTo` (position suivie côté client) |
| `play_soundscape` | `soundscapeId` | joue l'ambiance (iframe YouTube ou audio local) |

Le lecteur YouTube du portail embarque `enablejsapi=1` — les commandes passent
par `postMessage` (aucune dépendance ajoutée).

### Dashboard (admin)
Nouveau panneau **"Détection Famille & Menu de la semaine"** en bas de
`/dashboard/family` (4 onglets) :
1. **Membres & habitudes** — habitudes détectées (heure de retour moyenne,
   pièces fréquentes), édition manuelle des patterns + seuils d'alerte,
   QR personnel (affichage SVG + régénération).
2. **Journal d'activité** — tableau filtrable (membre, période, pièce).
3. **Statistiques** — temps moyen par pièce, heures de pointe, export rapport
   hebdomadaire (page imprimable → PDF).
4. **Menu de la semaine** — grille éditable 7 jours × midi/soir.

---

## 5. MESSAGES CONTEXTUELS (plages horaires)

| Plage | Message type |
|---|---|
| Anomalie (≥ 3 h sans scan, 8 h-22 h) | "Ousmane, tu n'as pas scanné depuis 3 h 40. Tout va bien ?" |
| Note personnelle (menu `notes` contient le prénom + prêt) | "Léa, ton smoothie fraise est prêt !" |
| 22 h - 6 h | "Bonne nuit, volets fermés, alarme activée." |
| 6 h - 9 h (enfant avec `leaveHome`) | "Bonjour Léa, petit-déjeuner prêt. École à 08:00." |
| 12 h - 14 h | "Bon appétit ! Le déjeuner c'est Riz au poisson." |
| 14 h - 17 h | "Bon après-midi Ousmane. Ce soir : Poulet Frites." |
| 17 h - 22 h | "Bonsoir Ousmane, bonne journée ? Dîner : Poulet Frites, prêt dans 25 min." |

---

## 6. ALERTES FAMILIALES (cron `checkFamilyAlerts`)

1. **Enfant sans check-in** après `childCheckInBy` (17h30) → urgent
2. **Pas de scan depuis `noScanHours`** pendant la journée → warning
3. **Absence > `noCheckInHours`** (24 h) → urgent + email foyer (`contactEmail`)
4. **Retard vs retour habituel** (`weekdays.returnHome` + `lateReturnMin`)

Anti-répétition : 3 h par foyer + membre + type. Notifications : push interne
(`sendPushToHousehold`) + SSE tablette. Déclenchement : `POST /api/alerts/check`
(manuel, dashboard) ou cron 15 min.

---

## 7. MATRICE DES COMMANDES VOCALES (50)

Format : commande → moteur → réponse attendue. ✔ = vérifiée par API pendant le
développement ; ○ = couverte par le routeur regex (mêmes mécanismes).

### Médias & playlists
1. ✔ "Maellis, lance la playlist Soirée Famille" → regex → playlist lancée + lecteur ouvert
2. ✔ "Maellis, mets du jazz" → regex → playlist Musique du Soir
3. ○ "Maellis, mets du pop / rock / rap / classique / blues / reggae / electro" → playlist par genre
4. ✔ "Maellis, joue Inception" → titre inconnu → message honnête + playlists
5. ○ "Maellis, joue [titre présent]" → lance le média via sa playlist
6. ✔ "Maellis, musique aléatoire" → shuffle
7. ✔ "Maellis, prochain titre" → média suivant
8. ○ "Maellis, suivant / passe au suivant / skip" → idem
9. ✔ "Maellis, mets en pause" → pause postMessage
10. ○ "Maellis, pause" → idem
11. ✔ "Maellis, stop" → arrêt + fermeture
12. ○ "Maellis, arrête la lecture / la musique" → idem
13. ✔ "Maellis, volume 50%" → setVolume 50
14. ○ "Maellis, volume 30%" → setVolume 30
15. ✔ "Maellis, plus fort" (volume_up, dashboard) → +20 %
16. ✔ "Maellis, moins fort" (volume_down) → -20 %
17. ✔ "Maellis, continue le film" → reprise postMessage
18. ○ "Maellis, reprends" → idem
19. ✔ "Maellis, avance de 10 minutes" → seekTo +600 s
20. ○ "Maellis, recule de 5 minutes" → seekTo -300 s
21. ✔ "Maellis, retour au début" → seekTo 0
22. ✔ "Maellis, ambiance pluie" → Pluie douce
23. ○ "Maellis, ambiance forêt / mer / feu" → soundscape correspondant
24. ○ "Maellis, bruits de mer" → idem
25. ✔ "Maellis, musique pour cuisiner" → playlist contexte cuisine

### Films
26. ✔ "Maellis, quel film ce soir ?" → 3 recommandations IA
27. ✔ "Maellis, lance un film" → 3 propositions (choix vocal ensuite)
28. ○ "Maellis, recommande-moi un film" → idem
29. ✔ "Maellis, ajoute Interstellar à la playlist Soirée Famille" → ajout + Mur Familial
30. ○ "Maellis, films similaires à American History X" (dashboard) → mode similar

### Famille
31. ✔ "Maellis, qui est à la maison ?" → "À la maison : Ousmane à l'entrée…"
32. ✔ "Maellis, où est Léa ?" → pièce ou "n'a pas scanné depuis X h"
33. ○ "Maellis, où se trouve Aminata ?" → idem
34. ○ "Maellis, dernière position de Léa" → idem

### Menu
35. ✔ "Maellis, qu'est-ce qu'on mange ce soir ?" → menu midi + soir (via LLM si apostrophes vocales)
36. ○ "Maellis, quel est le menu du jour ?" → idem (regex)
37. ○ "Maellis, c'est quoi le dîner ce soir ?" → idem

### Informations (existants enrichis)
38. ✔ "Maellis, météo" → Open-Meteo temps réel
39. ✔ "Maellis, actualités" → RSS
40. ✔ "Maellis, une blague" / "citation" / "savais-tu" → contenu
41. ✔ "Maellis, recette de poulet" → moteur recettes
42. ✔ "Maellis, recette aléatoire" → TheMealDB / foyer
43. ✔ "Maellis, minuteur 5 minutes" → timer
44. ✔ "Maellis, calcule 15 + 27" → calculatrice

### Système (existants)
45. ✔ "Maellis, aide" → catégories de commandes (mises à jour avec les nouvelles)
46. ✔ "Bonjour / merci / au revoir" → salutations contextuelles
47. ✔ "Comment tu t'appelles ?" → nom de l'assistant
48. ✔ "Rappelle-moi de…" → rappels
49. ○ "Maellis, mode silencieux" → quiet mode
50. ✔ Commande libre non reconnue → LLM (réponse naturelle) ou apprentissage
    ("Je n'ai pas compris, pouvez-vous reformuler ?")

### Gestion des erreurs
- Micro muet/refusé → bannière + **saisie texte de secours** (overlay)
- OpenRouter down → SDK interne → regex → "Je n'ai pas compris…"
- Film/playlist introuvable → message honnête + suggestions
- Session expirée (dashboard) → 401 géré
- Réseau perdu → toast "Réessayer" (overlay)

---

## 8. FLUX DE DÉMONSTRATION (description textuelle)

1. **Arrivée d'Ousmane** — il scanne le QR de l'Entrée avec son téléphone →
   portail de la pièce → il touche son avatar ("C'est moi !") → bannière
   "Bonsoir Ousmane, bonne journée ? Dîner : Poulet Frites, prêt dans 25 min."
   → les autres membres reçoivent le push "Ousmane est arrivé à l'entrée".
2. **Identification par QR personnel** — l'impression du QR perso est dans le
   dashboard (onglet Famille → QR) → sur la tablette du Salon, bouton scan →
   lecture du QR → identification instantanée sans chercher d'avatar.
3. **Soirée film** — "Maellis, quel film ce soir ?" → 3 propositions →
   "Maellis, lance la playlist Soirée Famille" → lecteur plein écran lancé sur
   Les Temps Modernes → "Maellis, avance de 10 minutes" → seek →
   "Maellis, pause" → la position est sauvegardée pour tout le foyer
   (Continue Watching).
4. **Ambiance** — "Maellis, ambiance pluie" → lecteur d'ambiance lancé →
   "Maellis, stop" → arrêt.
5. **Surveillance douce** — 17 h 35 : Léa n'a pas scanné → push "Léa n'a pas
   fait son check-in (limite 17:30)" sur les téléphones parents ; le dashboard
   famille liste l'alerte et l'historique complet.
6. **Rapport hebdo** — le parent ouvre le dashboard → Famille → Statistiques →
   "Rapport hebdomadaire (PDF)" → page imprimable (scans/jour, temps moyen par
   pièce, heures de pointe, menu).

---

## 9. CONFIGURATION & EXPLOITATION

- **OPENROUTER_API_KEY** : dans `.env` (jamais commité). En production
  (Coolify), renseigner la variable d'environnement du conteneur.
- **OPENROUTER_MODEL** : défaut `meta-llama/llama-3.1-8b-instruct`
  (modifiable : `:free` pour la variante gratuite).
- **CRON_SECRET** : protège `/api/cron/*` et `/api/alerts/check?secret=`.
- **Seed démo** : `bun run scripts/seed-family.ts` (membres + patterns + menu
  + 145 scans historiques) — scripts `seed-soundscapes` intégré au même esprit.
- **Simulation** : `bun run scripts/simulate-scans.ts` (6 scénarios de messages
  + 10 scans API réels + statut présence).
- **RGPD** : scans > 30 jours purgés par le cron ; consentement GPS déjà géré
  par le module existant (FamilyMember.consentGiven / autoDeleteDays).
- **Hors ligne / multi-appareils** : le portail est une page unique à état
  léger (refetch = sync) ; les positions de lecture et scans sont en base →
  synchronisés entre mobile/tablette/TV via le QR.

## 10. LIMITES CONNUES (transparents)

- STT Web Speech API : Chrome/Edge recommandés ; le wolof n'est pas supporté
  (fr-FR obligatoire — comme convenu).
- Le contrôle volume/seek cible le lecteur YouTube du portail via postMessage ;
  sans lecteur ouvert, la commande vocale reste confirmée mais sans effet
  audible (documenté pour évolution).
- Le statut "en route" (orange) dépend du module GPS existant
  (consentement + trackingToken) — sans app mobile active, les membres
  apparaissent présents/absents via les scans.
- Headless (tests automatisés) : micro et TTS indisponibles → validation
  effectuée via saisie texte, chips, POST API et événements DOM.
