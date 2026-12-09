# AGENTS.md — Ma Mangathèque

Règles à respecter pour tout agent (ou développeur) qui travaille sur ce dépôt.

## Objectif du projet

Application web qui permet de lister tous les mangas que l'on possède. L'ajout d'un tome se
fait de trois façons :

1. **manuellement** (formulaire : n° de tome, ISBN, titre) ;
2. **en scannant le code-barres** (EAN-13 / ISBN) via la caméra du navigateur, avec
   récupération automatique des métadonnées ;
3. **via un import** de fichier CSV, JSON ou Excel (XLSX, contenu envoyé en base64 à
   `POST /api/import` avec `format: "xlsx"` ; parsing avec la lib `xlsx` dans `lib/xlsx.ts`,
   une ligne de la feuille = une série avec la liste des tomes possédés : « 1>6 » = plage 1 à 6,
   « 1-2-5 » = tomes 1, 2, 5, « Unique » = tome 1 ; colonnes « Volumes », « Manque », « FINI »
   ignorées, « Continu/Stop » → `Series.status`).

Les données sont stockées dans une base **PostgreSQL**.

## Stack

- **Next.js 15 (App Router) + React 19 + TypeScript** (strict)
- **Prisma** comme ORM, schéma dans `prisma/schema.prisma`
- **PostgreSQL** en local via `docker-compose.yml` (bind `127.0.0.1` uniquement)
- **@zxing/browser** pour le scan de code-barres côté navigateur
- **PapaParse** pour le parsing CSV, **zod** pour la validation des entrées d'API
- **@multiversx/sdk-core** (vérification de signature ed25519 côté serveur) et
  **@multiversx/sdk-extension-provider / sdk-wallet-connect-provider / sdk-web-wallet-provider**
  (connexion wallet côté navigateur) pour le **Sign-In with MultiversX** : challenge
  signé dans `lib/wallet.ts`, routes `GET /api/auth/wallet/challenge` et
  `POST /api/auth/wallet/login` (publiques dans `middleware.ts`), boutons dans
  `components/WalletLoginButtons.tsx`. Les xalias (herotags `.mx`/`.elrond`) sont
  résolus via l'API publique `api.multiversx.com`. Le bouton xPortal (WalletConnect)
  n'apparaît que si `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` est renseigné. Un compte
  wallet a `User.walletAddress` renseigné et `passwordHash` null (e-mail dérivé de
  l'adresse).

## Arborescence

```
app/                  Pages (App Router) et routes API (app/api/**/route.ts)
components/           Composants client ("use client" uniquement si nécessaire)
lib/                  db.ts (client Prisma), isbn.ts (validation/lookup ISBN), fansites.ts (scraping Nautiljon / Manga-News), series.ts (helpers)
prisma/               schema.prisma
```

## Commandes

```bash
npm install                 # installe les deps + prisma generate (postinstall)
cp .env.example .env        # puis ajuster DATABASE_URL si besoin
npm run db:up               # démarre PostgreSQL (Docker, 127.0.0.1:5432)
npm run db:migrate          # applique les migrations Prisma
npm run dev                 # http://localhost:3000
npm run typecheck           # tsc --noEmit
npm test                    # tests unitaires des parseurs (node --test, Node 22+)
npm run build               # build de production
npm run db:studio           # interface Prisma
```

## Conventions de code

- **Langue** : code, identifiants et commentaires en **anglais** ; interface et textes
  utilisateur en **français**.
- Composants serveur par défaut ; `"use client"` uniquement pour l'interactivité
  (formulaires, scanner caméra).
- Toute entrée d'API est validée avec **zod** avant usage.
- **Parité site ↔ MCP** : toute fonctionnalité exposée sur le site (UI et/ou route API)
  doit aussi être disponible comme outil MCP dans `lib/mcp/server.ts`, et réciproquement
  (ex. suppression d'un tome : bouton sur la page série + `DELETE /api/volumes/[id]` +
  outil `delete_volume`). La logique métier partagée (import, backup, refresh métadonnées…)
  vit dans `lib/` et est appelée à la fois par les routes API et par les outils MCP, pour
  garantir cette parité structurellement.
- Après chaque modification de `prisma/schema.prisma`, lancer `npm run db:migrate` et
  committer la migration générée.
- Ne pas ajouter de dépendance sans en discuter d'abord dans la PR.
- Ne jamais committer de secret : `.env` et `.env*.local` sont ignorés (`*.env`).
- Pas de commentaires inutiles dans le code.

## Données externes et sécurité

- La route `POST /api/scan` interroge au runtime les API publiques **catalogue BnF (SRU,
  index `bib.ean` puis `bib.anywhere` — dépôt légal français, fiable pour les mangas édités en
  France)**, **Sudoc** (`isbn2ppn` puis notice UNIMARC), **Google Books** et **OpenLibrary** pour
  les métadonnées d'un ISBN, en parallèle ; BnF est prioritaire, puis Sudoc. Chaque tentative
  est loguée (`[scan] isbn=… -> …`) dans journalctl.
  La couverture provient de Google Books / OpenLibrary, d'une sonde
  `covers.openlibrary.org/b/isbn/<ISBN>-L.jpg` pour le tome, ou d'**AniList** (recherche par
  titre) en dernier recours. Aucune clé API n'est nécessaire ; ne pas en hardcoder.
- **Nautiljon** et **Manga-News** servent de sources complémentaires via scraping HTML (pas
  d'API publique) dans `lib/fansites.ts` : recherche par titre (`/mangas/?q=…` et
  `/index.php/recherche/?q=…&t=16`) intégrée à `searchByTitle` (après BnF/Sudoc), et lookup
  ISBN de dernier recours (`lookupIsbnWithFansites`, l'index plein texte de Nautiljon
  contient les EAN des tomes). Les requêtes envoyent un User-Agent navigateur ; Nautiljon
  est derrière Cloudflare, donc ces sources échouent silencieusement (null) si le site
  bloque — les parseurs sont purement regex et testés dans `tests/fansites.test.ts`
  (`npm test`, Node 22+ strip-types, `tests/` exclu du tsconfig).
- La page d'accueil liste les séries en grille de couvertures ou en liste (choix persisté
  en localStorage) ; `/series/[id]` détaille une série avec ses tomes dans les deux modes.
  Chaque série a un bouton « Ajouter un tome » (saisie manuelle ou scan) ; `POST /api/scan`
  accepte un `seriesId` optionnel pour rattacher le tome scanné à cette série même sans
  métadonnées.
- Ne jamais exposer la base ou l'app publiquement : le port PostgreSQL reste bindé sur
  `127.0.0.1` dans `docker-compose.yml`.
- Les ISBN sont normalisés en ISBN-13 (validation de la somme de contrôle) avant stockage.

## Modèle de données

- `Series` : une série de manga (titre, auteur, éditeur, couverture, résumé, tags, `status`
  `CONTINU` | `STOP` — souhait de continuer la série, lu depuis la colonne « Continu/Stop » à
  l'import XLSX ; affiché en badge avec « Trous »/« Complète » calculé depuis les tomes possédés
  dans `lib/volumes.ts`).
- `Volume` : un tome possédé, rattaché à une `Series`, avec `number`, `isbn` (unique),
  `source` (`MANUAL` | `SCAN` | `IMPORT`).

## Vérifications avant toute PR

```bash
npm run typecheck
npm run build
```

Les deux doivent passer. Décrire dans la PR les commandes exécutées et le résultat.

## Versionnage

- Le numéro de version est le champ `version` de `package.json` (semver), affiché en pied de
  page et dans le menu Paramètres. L'incrémenter à chaque livraison (feat → minor, fix → patch).

## Déploiement

- **Toujours déployer sur le serveur `192.168.3.17`** après chaque livraison mergée sur `main`
  (la production n'est pas le poste local).
- Procédure :
  1. `rsync -az --delete` du dépôt vers `root@192.168.3.17:/opt/magatheque/` en excluant
     `node_modules`, `.next`, `.git`, `.env` (le `.env` du serveur est conservé) ;
  2. sur le serveur : `npm install` puis `npx prisma migrate deploy` ;
  3. **builder en local** (`npm run build`) et rsync uniquement `.next/` vers le serveur —
     le serveur n'a que 512 Mo de RAM, `next build` y fait OOM ;
  4. `systemctl restart magatheque` (service systemd : `npm run start` sur `127.0.0.1:3000`,
     nginx en reverse proxy HTTPS sur le port 443) ;
  5. smoke test : `curl -k https://192.168.3.17/` (version en pied de page), `POST /api/mcp`
     (`initialize`), `GET /api/series`.
- La base de prod est le conteneur Docker `magatheque-db-1` du serveur (PostgreSQL bindé sur
  `127.0.0.1:5432` là-bas) ; ne jamais l'exposer publiquement.

## Conventions de commit

Messages courts, style conventionnel (`feat:`, `fix:`, `chore:`, `docs:`), en français ou
en anglais. Une branche par sujet, PR vers `main`.
