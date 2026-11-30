# Gestion commerciale — pièces auto et engins

Application web de gestion commerciale pour une société de vente de pièces de rechange auto et engins :
une société, un dépôt, 5 à 6 utilisateurs, vente en compte (devis → BC → BL → facture → avoir) et au comptoir avec ticket.

Stack reprise de gestion.veridis.ma (charte propre au client : « Atelier & signal », graphite et orange, polices Archivo, Inter, JetBrains Mono) :

- **Interface** : Vue 3 + Vite (dossier `frontend/`), compilée dans `backend/public`
- **API** : Node.js 20+ et Express 5 (dossier `backend/`)
- **Base** : PostgreSQL 16 — schéma dans `backend/sql/`, appliqué automatiquement au démarrage
- **Hébergement** : Docker Compose (application, PostgreSQL, Caddy pour le HTTPS) — voir `docker-compose.prod.yml` et `deploy/`

## Modules

| Lot | Contenu | État |
| --- | --- | --- |
| 1 — Socle et catalogue | Connexion, rôles et droits, paramètres société, articles (références OEM, équivalences, compatibilités véhicules/engins), familles, marques, stock et ajustements, clients, fournisseurs, import CSV, journal | fait |
| 2 — Ventes | Devis → commande → BL → facture → avoir, regroupement de BL, facture directe (BL automatique), PDF A4 aux couleurs de la charte, montant en lettres | fait |
| 3 — Comptoir et règlements | Sessions de caisse, vente rapide à la douchette, multi-paiement et rendu monnaie, ticket 80 mm, facture du ticket, clôture avec écart ; encaissements, chèques et LCN en portefeuille, impayés, relevés clients et fournisseurs | fait |
| 4 — Achats et pilotage | Commandes fournisseurs, réceptions avec frais d'approche et coût moyen pondéré, factures et paiements fournisseurs, inventaire par écarts, tableau de bord (CA, marge, encours, alertes, meilleures ventes, stock dormant) | fait |

Page d'accueil selon le rôle : tableau de bord (gérant, commercial, comptable), comptoir (caissier), articles (magasinier).

## Règles clés

- Le **stock** est la somme des mouvements ; il ne bouge qu'à la livraison (BL, ticket), à la réception, à l'avoir et à l'ajustement (motif obligatoire).
- La **recherche** trouve une pièce par référence interne, code-barres, référence constructeur ou équivalente — saisie avec ou sans espaces, tirets, points — par désignation ou par véhicule compatible.
- Les **prix d'achat, coûts et marges** ne sont envoyés par l'API qu'aux rôles qui ont le droit « Prix d'achat : voir ».
- **Numérotation** de tous les documents (DV, BC, BL, FA, AV, TK, CF, BR, FF) : séquentielle par année, attribuée à la validation, sans trou (`prochain_numero()` dans la transaction). Un document validé est figé ; une facture se corrige par un avoir.
- **Dérogations** (droit « Dérogations : valider ») : stock insuffisant (si autorisé dans les paramètres), prix net sous le prix d'achat, plafond de crédit dépassé. Chaque dérogation est inscrite au journal.
- **Chiffre d'affaires** : factures + tickets − avoirs ; une facture éditée depuis un ticket n'est pas comptée deux fois.
- **PDF** générés côté serveur avec pdfmake (aucun navigateur requis) ; le ticket s'imprime depuis le navigateur sur imprimante thermique 80 mm.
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

Voir `DEPLOIEMENT.md` : démo gratuite sur Render + Neon, ou production sur serveur avec `deploy/install.sh` (pare-feu, Docker, `.env` généré, HTTPS automatique).
Sauvegarde quotidienne : `deploy/backup.sh` (à planifier avec cron, copie hors serveur via rclone).
