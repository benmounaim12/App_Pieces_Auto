# Mise en ligne

## Démo en ligne gratuite (Render + Neon) — environ 10 minutes

À utiliser pour montrer l'application au client, avec des données fictives uniquement.

1. **Base de données — Neon** (neon.com, gratuit) : « Create project », région Europe (Francfort), PostgreSQL 16 ou plus.
   Copier la *connection string* (`postgresql://…?sslmode=require`). Elle contient un mot de passe : ne pas la partager.
2. **Application — Render** (render.com, gratuit, connexion avec GitHub) : « New » → **Blueprint** → choisir le dépôt `App_Pieces_Auto`.
   Render lit `render.yaml` et demande deux valeurs :
   - `DATABASE_URL` : la connection string de Neon ;
   - `DEMO_PASSWORD` : le mot de passe des comptes de démonstration (par exemple `Demo2026!`).
3. « Apply ». La première construction prend quelques minutes. Au premier démarrage, l'application crée les tables,
   les comptes, le catalogue réel de JAYA Machines (104 articles, stock au 01/12/2026) et douze mois d'activité fictive. Quand Render affiche « Live », ouvrir l'adresse `https://pieces-auto-demo.onrender.com` (ou celle indiquée).

Comptes de démonstration (mot de passe : `DEMO_PASSWORD`) :

| Compte | Rôle | Arrive sur |
| --- | --- | --- |
| gerant@exemple.ma | Gérant (accès complet) | Tableau de bord |
| commercial@exemple.ma | Commercial (sans prix d'achat) | Tableau de bord |
| caisse@exemple.ma | Caissier comptoir | Comptoir |
| magasin@exemple.ma | Magasinier | Articles |
| compta@exemple.ma | Comptable | Tableau de bord |

Limites de l'offre gratuite : Render met l'application en veille après ~15 minutes sans visite ; la première page met alors
environ une minute à s'afficher. Ouvrir le lien quelques minutes avant la présentation.

Remettre la démo à zéro : dans Neon, supprimer puis recréer la base (ou exécuter `DROP SCHEMA public CASCADE; CREATE SCHEMA public;`),
puis « Manual Deploy → Restart » dans Render.

## Production (vraies données)

Ne jamais réutiliser la base de démonstration. Sur un petit serveur (VPS Ubuntu, 2 Go de RAM suffisent) :

```
git clone https://github.com/benmounaim12/App_Pieces_Auto.git gestion && cd gestion
sudo bash deploy/install.sh
```

Le script installe Docker, le pare-feu, génère les secrets dans `.env`, crée le compte gérant et active le HTTPS automatique
(Caddy) pour le nom de domaine indiqué. Sauvegarde quotidienne : planifier `deploy/backup.sh` avec cron et une copie hors du serveur (rclone).
Avant l'ouverture : renseigner les paramètres de la société (ICE, IF, RC, Patente, CNSS, RIB) dans l'écran Paramètres.
