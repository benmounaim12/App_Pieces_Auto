# Gestion commerciale — pièces auto et engins

Application web de gestion commerciale pour une société de vente de pièces de rechange auto et engins :
une société, un dépôt, 5 à 6 utilisateurs, vente en compte (devis → BC → BL → facture → avoir) et au comptoir avec ticket.

Stack reprise de gestion.veridis.ma (charte propre au client : « Atelier & signal », graphite et orange, polices Archivo, Inter, JetBrains Mono) :

- **Interface** : Vue 3 + Vite (dossier `frontend/`), compilée dans `backend/public`
- **API** : Node.js 20+ et Express 5 (dossier `backend/`)
- **Base** : PostgreSQL 16 — schéma dans `backend/sql/`, appliqué automatiquement au démarrage
- **Hébergement** : Docker Compose (application, PostgreSQL, Caddy pour le HTTPS) — voir `docker-compose.prod.yml` et `deploy/`

## Avancement

| Lot | Contenu | État |
| --- | --- | --- |
| 1 — Socle et catalogue | Connexion, rôles et droits, paramètres société, articles (références OEM, équivalences, compatibilités véhicules/engins), familles, marques, stock et ajustements, clients, fournisseurs, import CSV, journal | **fait** |
| 2 — Ventes et stock | Devis, commandes, BL, factures, avoirs, sorties de stock, PDF conformes | à faire |
| 3 — Comptoir et règlements | Écran comptoir, ticket 80 mm, clôture de caisse, règlements, chèques et LCN, relevés | à faire |
| 4 — Achats et pilotage | Commandes et réceptions fournisseurs, CMUP, frais d'approche, inventaire, tableaux de bord | à faire |

Le schéma de base contient déjà les tables des lots 2 à 4 (documents de vente et d'achat, lignes, mouvements, règlements, numérotation sans trou).

## Règles clés

- Le **stock** est la somme des mouvements ; il ne bouge qu'à la livraison (BL, ticket), à la réception, à l'avoir et à l'ajustement (motif obligatoire).
- La **recherche** trouve une pièce par référence interne, code-barres, référence constructeur ou équivalente — saisie avec ou sans espaces, tirets, points — par désignation ou par véhicule compatible.
- Les **prix d'achat, coûts et marges** ne sont envoyés par l'API qu'aux rôles qui ont le droit « Prix d'achat : voir ».
- **Numérotation** des factures et avoirs : séquentielle par année, attribuée à la validation, sans trou (`prochain_numero()` dans la transaction).
- **Droits** par module × action (voir, créer, modifier, valider, supprimer, exporter), vérifiés côté serveur. Le rôle Gérant est verrouillé ; on ne peut attribuer que des droits qu'on possède ; il reste toujours un gérant actif.

## Usage local

```
# PostgreSQL local : base « gestion » (ou DATABASE_URL=postgres://…)
cd backend && npm install && npm run seed:demo   # données fictives, mot de passe Demo2026!
npm start                                        # API sur http://localhost:3000
cd ../frontend && npm install && npm run build   # interface servie par l'API
```

Comptes de démonstration : `gerant@`, `commercial@`, `caisse@`, `magasin@`, `compta@exemple.ma` (mot de passe `Demo2026!`).

Ou tout en Docker : `docker compose up --build` puis http://localhost:3000.

Tests de l'API : créer une base `pieces_test`, puis `cd backend && TEST_DATABASE_URL=postgres://…/pieces_test npm test` (la base est réinitialisée).

## Mise en production

Sur un serveur Ubuntu neuf : cloner le dépôt puis `sudo bash deploy/install.sh` (pare-feu, Docker, `.env` généré, HTTPS automatique).
Sauvegarde quotidienne : `deploy/backup.sh` (à planifier avec cron, copie hors serveur via rclone).
