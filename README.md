# Ma Mangathèque

Application web pour lister tous les mangas que l'on possède.

## Fonctionnalités

- **Liste des séries et des tomes possédés** (page d'accueil), affichable en grille de
  couvertures ou en liste (choix mémorisé), avec **champ de recherche** (titre/auteur/éditeur,
  insensible aux accents) et **filtre par tag** (multi-sélection) ; les tags sont visibles aussi
  dans la vue liste. Un clic sur une série ouvre sa page dédiée
  (`/series/[id]`) où les tomes s'affichent aussi en couvertures ou en liste.
- **Ajout d'un tome par série** via le bouton « Ajouter un tome » de chaque série (carte
  d'accueil ou page `/series/[id]`) : saisie manuelle (n°, ISBN, titre) ou scan de
  code-barres rattaché à cette série (`POST /api/scan` avec `seriesId`).
- **Scan de code-barres** (EAN-13 / ISBN) via la caméra **ou saisi manuellement** dans le
  panneau de scan : les métadonnées du tome sont
  récupérées automatiquement (catalogue BnF en priorité, puis Sudoc, Google Books et
  OpenLibrary ; en dernier recours Nautiljon et Manga-News ; couverture via Google Books /
  OpenLibrary / AniList / Nautiljon / Manga-News, et sonde OpenLibrary par ISBN pour la
  couverture du tome) et la série est créée ou complétée automatiquement.
- **Import** de fichier CSV, JSON ou Excel (`.xlsx`) pour ajouter des tomes en masse (menu
  **Paramètres**, avec la sauvegarde/restauration de la base). Les séries importées affichent
  un badge de statut (« À continuer » / « Arrêtée », colonne « Continu/Stop » du tableur) et un
  badge « Trous » / « Complète » calculé depuis les tomes possédés (n° manquants entre 1 et le
  plus grand tome possédé).
- Base de données **PostgreSQL**.

## Design

**Logo** (thème manga : bulle de dialogue à contour d'encre, sparkle, lignes de vitesse, trame de
points), dessiné en vectoriel dans VectorCraft : source `design/logo.vectorcraft`, exports
`app/icon.svg` (favicon), `public/logo.svg`, `public/logo-512.png`, `public/logo-192.png`.

Maquette UI (4 écrans : accueil couvertures/liste, détail série, panneau d'ajout de tome) :
`design/ma-magatheque-ui.figcraft`, réalisée avec FigCraft (preset « Modern Obsidian Dark » :
fond `#09090B`, cartes `#18181B`, accent indigo `#6366F1`, police Plus Jakarta Sans, rayons
16/12px). Les tokens sont reflétés en variables CSS dans `app/globals.css`.
**Animations de feedback** (succès/échec après un scan ou un ajout) : icônes dessinées dans
VectorCraft (`design/icons-feedback.svg`), motion prototypée dans EffectCraft
(`design/feedback-anim.ecproj`), puis animées en pur CSS (tracé + pop + shake, zéro dépendance)
dans `components/FeedbackToast.tsx`.
L'interface est **responsive mobile-first** : grille de couvertures 2 colonnes, barre
d'outils sticky avec boutons tactiles (44px), champs en 16px (pas de zoom iOS), en-tête de
série compact sur `/series/[id]`.

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Prisma · PostgreSQL · ZXing (scan caméra) ·
PapaParse (CSV) · zod (validation) · @multiversx/sdk-js (connexion wallet).

## Prérequis

- Node.js >= 20
- Docker (pour PostgreSQL en local)

## Installation

```bash
npm install
cp .env.example .env
npm run db:up        # PostgreSQL sur 127.0.0.1:5432
npm run db:migrate   # crée le schéma
npm run dev          # http://localhost:3000
```

## Commandes utiles

| Commande | Description |
| --- | --- |
| `npm run dev` | serveur de développement |
| `npm run build` | build de production |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:up` / `npm run db:down` | démarre / arrête PostgreSQL |
| `npm run db:migrate` | migrations Prisma |
| `npm run db:studio` | interface Prisma Studio |

## API

| Méthode | Route | Description |
| --- | --- | --- |
| `GET` | `/api/series` | liste les séries avec leurs tomes |
| `POST` | `/api/series` | crée une série (champ `tags` optionnel : tableau de chaînes) |
| `GET` | `/api/series/[id]` | détail d'une série |
| `PATCH` | `/api/series/[id]` | met à jour les tags d'une série (`{ "tags": ["shonen", …] }`) |
| `DELETE` | `/api/series/[id]` | supprime une série et ses tomes |
| `POST` | `/api/series/[id]/volumes` | ajoute un tome manuellement à une série |
| `POST` | `/api/scan` | `{ "isbn": "..." }` → lookup métadonnées + ajout du tome |
| `POST` | `/api/import` | `{ "format": "csv" \| "json" \| "xlsx", "content": "..." }` → import en masse (`content` en base64 pour `xlsx`) |
| `POST` | `/api/import` | `{ "format": "csv" \| "json", "content": "..." }` → import en masse |
| `POST` | `/api/metadata/refresh` | rafraîchit les métadonnées/couvertures de tous les tomes avec ISBN (`seriesId` optionnel) |
| `GET` | `/api/backup` | télécharge la sauvegarde JSON de toute la bibliothèque |
| `POST` | `/api/backup` | restaure une sauvegarde JSON (remplace toute la bibliothèque, validée par zod) |
| `POST` | `/api/mcp` | serveur MCP (Streamable HTTP) — voir « Serveur MCP » |

## Authentification

Le site est protégé par une **page de connexion** (`/login`, onglets connexion / création de
compte) : un middleware redirige les visiteurs non authentifiés vers `/login` et renvoie `401`
sur les routes API. Les mots de passe sont hachés avec **scrypt** (API `crypto` native, aucune
dépendance ajoutée) et la session est un **cookie signé en HMAC-SHA256** (`AUTH_SECRET`, à
générer avec `openssl rand -hex 32`).

- **Mot de passe oublié** : `/forgot-password` envoie un lien de réinitialisation
  (`/reset-password?token=…`, valable 1 h, à usage unique, stocké haché en base). L'e-mail est
  envoyé via `sendmail` (`SENDMAIL_PATH`, `MAIL_FROM`) ; sans sendmail et hors production, le
  lien est retourné dans la réponse JSON et logué en console. Le changement de mot de passe
  invalide toutes les sessions existantes (`tokenVersion`).
- Routes : `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`,
  `GET /api/auth/me`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`.
- **Création de compte désactivable** : depuis la page **Paramètres** (section « Sécurité »), on
  peut bloquer la création de nouveaux comptes (réglage `registrationOpen` dans la table
  `AppSetting`, ouvert par défaut). Quand bloqué, `POST /api/auth/register` renvoie `403` et
  l'onglet « Créer un compte » disparaît de `/login` (`GET /api/auth/registration`, endpoint
  public en lecture seule). Équivalent MCP : outils `set_registration_open` /
  `get_registration_open`.

## Serveur MCP

L'application expose un **serveur MCP** (Model Context Protocol) sur `/api/mcp` (transport *Streamable HTTP*, mode sans état), implémenté avec `@modelcontextprotocol/sdk` (`app/api/mcp/route.ts`, `lib/mcp/`). Les outils réutilisent la logique existante (Prisma, lookup ISBN BnF/Sudoc/Google Books/OpenLibrary) :

| Outil | Description |
| --- | --- |
| `list_series` | liste les séries (filtres `query`, `tag`, `status`, `limit`) avec tomes possédés et numéros manquants |
| `get_series` | détail d'une série (`id` ou `title`) avec ses tomes et ses lecteurs |
| `list_readers` | liste les lecteurs et leur nombre de séries |
| `search_isbn` | métadonnées d'un ISBN sans ajout (indique si le tome est déjà possédé) |
| `add_volume` | ajout manuel d'un tome à une série (`seriesId`/`seriesTitle`, `number`, `title`, `isbn`) |
| `add_volume_by_isbn` | ajout d'un tome par ISBN, équivalent du scan (`seriesId` optionnel) |

### Authentification (YunoHost)

Par défaut, `/api/mcp` est protégé comme tout le site par le **SSO YunoHost (SSOwat)** du reverse proxy : une requête non authentifiée n'atteint jamais l'application. Côté application, la route accepte trois credentials : la **session cookie** (navigation), un **jeton OAuth 2.1** (voir ci-dessous) ou le **`MCP_API_KEY`** statique.

### OAuth 2.1 (recommandé pour les clients MCP)

L'application est son propre **serveur d'autorisation OAuth 2.1** (PKCE S256 obligatoire, *dynamic client registration*, refresh tokens rotatifs stockés hachés en base, access tokens signés HMAC 1 h) :

- discovery : `/.well-known/oauth-protected-resource/api/mcp` (RFC 9728) → `/.well-known/oauth-authorization-server` (RFC 8414) ; le `401` de `/api/mcp` renvoie `WWW-Authenticate: Bearer resource_metadata="…"` pour que les clients MCP lancent le flow automatiquement ;
- endpoints : `GET/POST /oauth/authorize` (consentement sur `/oauth/consent` après login), `POST /oauth/token`, `POST /oauth/register`, `POST /oauth/revoke` ;
- les clients MCP modernes (Claude Desktop, Cursor, VS Code…) n'ont qu'à pointer vers `https://<domaine>/api/mcp` : l'enregistrement du client et le consentement se font dans le navigateur. Toutes ces infos (URL + exemple de config) sont affichées dans **Paramètres → Serveur MCP** ;
- modèles Prisma : `OAuthClient`, `OAuthAuthorizationCode`, `OAuthRefreshToken`.

### Clé Bearer statique (alternative à OAuth)

Pour connecter un client MCP qui ne peut pas faire le flow OAuth : générez une clé depuis
**Paramètres → Serveur MCP** (« Générer une clé Bearer » — affichée une seule fois, stockée
uniquement sous forme de hash SHA-256 dans `AppSetting`), ou définissez **`MCP_API_KEY`** dans
`.env`. Le serveur MCP accepte alors `Authorization: Bearer <clé>` sur chaque requête
(comparaison à temps constant), sinon `401`. Outils MCP équivalents : `generate_mcp_api_key`,
`get_mcp_api_key_status`, `revoke_mcp_api_key`.

Exemple de configuration client :

```json
{
  "mcpServers": {
    "ma-magatheque": {
      "url": "https://<domaine>/api/mcp",
      "headers": { "Authorization": "Bearer <MCP_API_KEY>" }
    }
  }
}
```

## Format d'import

**CSV** (séparateur `;`, première ligne d'en-têtes) :

```csv
série;auteur;éditeur;tome;isbn;titre;cover
One Piece;Eiichiro Oda;Glénat;1;9782344014668;One Piece - Tome 1;https://...
```

**JSON** : tableau d'objets (ou objet avec une clé `volumes`) avec les clés `series`,
`author`, `publisher`, `number`, `isbn`, `title`, `coverUrl`.

**XLSX / Excel** (contenu envoyé en base64) : une feuille dont la première ligne est l'en-tête.
Deux mises en page sont reconnues :

- liste de séries (type tableur de collection) : en-têtes « TITRE MANGA », « Dernier Numéro »
  (tomes possédés : « 1>6 » = tomes 1 à 6, « 1>9-12-13-14 » = 1 à 9 + 12, 13, 14, « 1-2-5 » =
  tomes 1, 2 et 5, « Unique » → tome 1), « Auteur », « Illustrateur », « Editeur FR », « Type »,
  « Genre », « Thème » (Type/Genre/Thème deviennent des tags), « Continu/Stop » (devient le
  statut de la série : `CONTINU` / `STOP`) ; les colonnes « Volumes », « Manque » et « FINI »
  sont ignorées ;
- un tome par ligne, comme le CSV : en-têtes « série », « tome », « isbn », « titre », « auteur »,
  « éditeur », « cover ».

Dans la liste des séries, chaque carte affiche un badge « À continuer » / « Arrêtée » (statut)
et « Trous (n) » / « Complète » selon les tomes réellement possédés.

Les doublons (ISBN déjà présent, ou même n° de tome dans la même série) sont ignorés.

## Licence

MIT
