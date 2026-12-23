# Maellis — Maison Consciente

> **L'assistant intelligent de votre maison.** Transformez chaque pièce de votre foyer en
> espace connecté grâce aux QR codes : vos invités, votre famille et vos aides à domicile
> scannent un QR collé au mur et reçoivent exactement les bonnes informations.

![Version](https://img.shields.io/badge/version-2.2.0--v14-blue) ![Stack](https://img.shields.io/badge/stack-Next.js_16_·_Prisma_·_SQLite-000) ![Licence](https://img.shields.io/badge/licence-priv%C3%A9-red)

---

## Sommaire

1. [Le concept](#le-concept)
2. [Fonctionnalités](#fonctionnalités)
3. [QR Femme de ménage](#qr-femme-de-ménage) ⭐
4. [Démarrage rapide](#démarrage-rapide)
5. [Structure du projet](#structure-du-projet)
6. [API principales](#api-principales)
7. [Comptes de démo](#comptes-de-démo)

---

## Le concept

**Maellis** est une plateforme « maison consciente » à deux visages :

| Public | Ce qu'il fait |
| --- | --- |
| **Le foyer** (dashboard) | Configure ses zones QR, son contenu familial, ses services et ses consignes |
| **Les invités & proches** | Scannent les QR des pièces : portail familial immersif (musique, infos, agenda, famille, messages…) |
| **L'aide ménagère** | Scanne son QR dédié : pointage, checklists de ménage, alertes stocks, preuves photo |

Chaque **Zone** (Salon, Cuisine, Chambre, Entrée…) possède son QR code (`/scan/{slug}`).
Le portail s'adapte à la pièce : la Cuisine propose les recettes, l'Entrée est un portail
invité sécurisé (WiFi + messagerie), le **Salon** affiche la vie du foyer — et désormais
les onglets **Santé** et **Activités** juste sous les **Messages**.

---

## Fonctionnalités

### Dashboard (foyer)
- **Modules de la maison** : Mur familial, Coffre-fort, Bien-être, Ambiances, Recettes,
  Scanner, Zones & QR, YouTube, Photos, Radio, Infos, Agenda, Stock maison, Rappels,
  Analytics, Smart Shop, Tablette, Abonnement.
- **Module maison** (`?view=maison`) : WiFi du foyer, ville/météo exacte, menu de la
  semaine (diffusé dans le QR Cuisine) + sections **Santé** (rappels médicaments & RDV)
  et **Activités** (sorties, partenaires) — *déplacées ici depuis les Paramètres*.
- **Zones & QR** : gestion des pièces, QR Maison (hub chevalet), **QRCode Femme de ménage**,
  QR Logo personnalisé, export PDF, pairing NFC, analytics de scans.
- **Paramètres** : voix de l'assistant, connaissances, thème, notifications.

### Portail QR par pièce (`/scan/[slug]`)
- Onglets intelligents selon la pièce : Accueil, Divertissement, Infos, Agenda, Courses,
  Famille, Photos, **Messages** (salon), **Santé** + **Activités** (salon), Recettes
  (cuisine), WiFi + messagerie invité (entrée), Ménage (chambres)…
- Orbe vocale Maellis (STT + TTS local), détection famille, météo localisée, horoscope,
  radio en direct, cast TV.

### Nouveautés v2.3 — le QR caméléon & les tuiles ⭐

| Module | Où | Ce que ça fait |
| --- | --- | --- |
| **Nom d'assistant personnalisé** | Partout | Le foyer renomme l'assistant (ex. **Amina**) dans Paramètres → Voix : l'orbe, les annonces, le LLM (« Tu es Amina… ») et le mot de réveil suivent — plus aucun « Maellis » en dur. |
| **Onglet Apps** | QR salon | Grosses tuiles Netflix, YouTube, Spotify, Prime Video, Facebook, Instagram, TikTok, WhatsApp, Telegram, Google — un clic ouvre l'appli du téléphone (lien profond) avec repli site web. Personnalisable dans **Module maison → Apps**. |
| **QR caméléon** | QR salon | Bandeau qui change selon l'heure : **07h–10h** rappels du jour (RDV, médicaments, courses, ménage), **18h–21h** dîner (menu du jour) + films/musique suggérés, **23h–07h** checklist nuit + bruit blanc. Recalcul auto toutes les 15 min. |
| **Tâches familiales** | QR cuisine + Module maison | Répartition « **Je prends / Fait** » en un tap — chaque membre s'identifie, prend une tâche (poubelles, pain, plantes), la marque faite. Fini les « qui devait le faire ? ». |
| **Appareil / Garantie** | QR salon (Dépannage) + Vie pratique → Garanties | Fiches appareils : date d'achat, numéro de série, contact SAV cliquable, **alerte de garantie** (orange ≤ 30 j, rouge expirée). |
| **Bouton Panique** | QR entrée & chambre | Appui **long discret** (1,2 s, silencieux) → voile d'assistance : WhatsApp pré-rempli vers les contacts de confiance avec **position GPS réelle** (lien Google Maps) + appel direct. |
| **Cast TV Samsung** | QR salon (Dépannage → Diffuser) | Google Cast natif + **Mode TV** : `/tv?v=ID` plein écran dans le navigateur de la TV avec QR à scanner. |

---

## Déploiement production ⭐

L'application est déployée sur **Coolify** (`http://38.247.134.241:8000`) et servie en
HTTPS sur **https://qrdomotik.qrtags.pro** (certificat auto, géolocalisation OK).

- **Build pack** : `dockerfile` (repo) — build bun + Next.js standalone, `prisma db push`
  au démarrage (entrypoint), seed SuperAdmin automatique.
- **Healthcheck** : `GET /api/health` activé — le statut Coolify passe à `running:healthy`.
- **Base de données** : SQLite dans `/app/data/custom.db` (à l'intérieur du conteneur ;
  prévoir un volume si les données doivent survivre aux redéploiements).
- **Comptes seedés** : `superadmin@maellis.io` + `admin@maison-consciente.com` (via
  `/api/seed-admin`, secret `x-admin-seed-secret`).

---

## QR Femme de ménage ⭐

Un portail 100 % mobile (`/menage/{slug}`) pensé pour votre aide ménagère, paramétrable
en 2 minutes depuis **Zones & QR → onglet « QRCode Femme »**.

### Ce que voit l'aide ménagère

1. **Accueil & pointage rapide** — gros bouton « Je arrive » / « Je pars » : chaque passage
   est horodaté automatiquement (suivi des heures et de la présence).
2. **Consigne du jour / Priorités** — bandeau ambre visible en haut
   (ex. « Changer les draps de la chambre 2 aujourd'hui », « Ne pas toucher au bureau »)
   + bouton **Écouter** (lecture vocale 10 s via le navigateur, idéal sans lecture).
3. **Checklist par zone** — Entrée/Salon, Chambre, Salle de bain, Cuisine : grosses cases
   à cocher (téléphone), progression globale et par zone, validation visuelle en vert.
4. **Produits, matériel & consignes de sécurité** — emplacement du matériel (balai,
   serpillière, microfibres, aspirateur), fiches « quel produit pour quelle surface »
   (ex. « Spray bleu = vitres », « Pas de javel sur le marbre »), code couleur des chiffons
   (rouge = toilettes, bleu = vitres, jaune = cuisine).
5. **Gestion des stocks (1 clic)** — « Plus de lessive », « Plus de javel », « Plus de sacs
   poubelle », « Plus de papier toilette », « Plus de liquide vaisselle » : un clic ajoute
   l'article à la **liste de courses** du foyer et, si activé, ouvre un **message WhatsApp
   pré-rempli** vers le propriétaire.
6. **Signalement d'anomalie & preuve visuelle** — photo (appareil du téléphone) + note
   courte (ampoule grillée, fuite…) ; bouton « **Ménage terminé** » avec 1-2 photos des
   pièces principales.
7. **Infos pratiques & contact** — WhatsApp / appel direct du propriétaire + checklist
   finale de départ (fenêtres, clim, lumières, gaz, porte verrouillée).

### Ce que voit le foyer (dashboard)

- Le **QR code** (copie d'URL, PNG imprimable) ;
- Le **paramétrage complet** : contacts + alertes WhatsApp, consigne du jour, checklists
  par zone (préremplies), fiches produits (texte ou image), codes couleur, stocks,
  consignes de départ ;
- L'**historique** : pointages arrivée/départ, tâches cochées, alertes stocks, anomalies
  avec photos, fins de ménage.

### Technique

| Élément | Détail |
| --- | --- |
| Modèles Prisma | `HousekeeperConfig` (paramétrage JSON par section) · `HousekeeperLog` (journal) |
| API dashboard | `GET/PUT/POST /api/housekeeper/config` (session requise) |
| API portail | `GET/POST /api/housekeeper/portal` (public, accès par slug) |
| Actions portail | `arrival` · `departure` · `task` · `departure_task` · `supply` · `issue` · `done` |
| Photos | compressées côté client (canvas, ~900 px JPEG) puis stockées en dataURL dans le journal |
| État du jour | dérivé des logs du jour — aucun reset manuel nécessaire |

---

## Démarrage rapide

```bash
# 1. Dépendances
bun install        # ou npm install

# 2. Base de données SQLite (.env → DATABASE_URL="file:./db/custom.db")
bunx prisma db push
bunx prisma generate

# 3. (Optionnel) Données de démo : foyer Maellis + 4 zones + famille
bunx tsx prisma/seed-demo.ts
bunx tsx prisma/seed-superadmin.ts

# 4. Serveur de développement (port 3000)
bun run dev        # ou npm run dev
```

Ouvrez [http://localhost:3000](http://localhost:3000) :

- `/` — landing publique
- `/connexion` — accès foyer
- `/scan/salon-demo` — QR Salon de démo
- `/dashboard?view=zones` → onglet **QRCode Femme** — paramétrage du QR ménage
- `/menage/{slug}` — portail de l'aide ménagère (slug affiché dans le dashboard)

### Variables d'environnement (.env)

```ini
DATABASE_URL="file:./db/custom.db"
# Optionnel — voix, YouTube, notifications, IA…
```

---

## Structure du projet

```
src/
├── app/
│   ├── menage/[slug]/        # ⭐ Portail public femme de ménage
│   ├── scan/[slug]/          # Portail QR par pièce (ScanPortalView)
│   ├── maison/[code]/        # Hub « Contrôle de la Maison » (chevalet)
│   ├── dashboard/            # Dashboard foyer (settings, widgets…)
│   └── api/
│       ├── housekeeper/      # ⭐ config (dashboard) + portal (public)
│       ├── scan/             # Payload du portail QR (santé, activités, life…)
│       └── …                 # vault, menu, media, playlists, smart-shop…
├── components/
│   ├── zones/                # zone-manager (onglets), ⭐ housekeeper-panel
│   ├── maison/               # ⭐ maison-modules + health-panel + activities-panel
│   ├── scan/                 # portal-view (onglets QR), widgets famille/vie
│   └── …
├── actions/                  # Server actions (santé, activités, smart shop…)
└── core/                     # db, auth (Lucia), guards, conscious-engine
prisma/
└── schema.prisma             # ⭐ HousekeeperConfig + HousekeeperLog
```

---

## API principales

| Route | Méthodes | Usage |
| --- | --- | --- |
| `/api/scan` | POST | Payload complet du portail QR (zone, widgets, famille, **santé**, **activités**) |
| `/api/housekeeper/config` | GET · POST · PUT | Paramétrage QR Femme de ménage (dashboard, session) |
| `/api/housekeeper/portal` | GET · POST | Portail public ménage (slug) + toutes ses actions |
| `/api/qrcode/maison` | GET | QR « hub » toutes zones (chevalet) |
| `/api/menu` | GET · PUT | Menu de la semaine (QR Cuisine) |
| `/api/vault` | GET · POST · PUT | Coffre-fort (WiFi public, codes…) |

---

## Comptes de démo

Après `seed-superadmin.ts` :

- **SuperAdmin** : `admin@maison-consciente.com` / `MaisonAdmin2025!` (personnalisables via `ADMIN_EMAIL` / `ADMIN_PASSWORD`, à changer en production)
- **Zones démo** : `/scan/salon-demo`, `/scan/cuisine-demo`, `/scan/chambre-demo`, `/scan/entree-demo`

---

*Maellis — l'assistant qui rend votre maison attentive, pas juste connectée.*
