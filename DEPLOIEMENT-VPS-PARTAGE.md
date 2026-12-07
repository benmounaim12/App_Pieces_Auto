# Mise en service sur le serveur partagé avec la gestion (gestion.veridis.ma)

Un seul serveur héberge deux outils. Le Caddy de la gestion est l'unique point d'entrée (ports 80 et 443) et sert les deux adresses :
`gestion.veridis.ma` → gestion ; `jaya.veridis.ma` → cette application. Chaque outil a sa propre base PostgreSQL et son propre dossier.

## 1. DNS
Ajouter un enregistrement `A` : nom `jaya` → même adresse IP que `gestion` (TTL 300). Vérifier : `nslookup jaya.veridis.ma`.
Attendre que la réponse soit la bonne avant l'étape 3 (sinon le certificat HTTPS ne peut pas être délivré).

## 2. Mettre à jour la gestion (elle porte le Caddy partagé)
```
cd ~/gestion && git pull
cp .env .env.sauvegarde
grep -q '^PIECES_DOMAIN=' .env || echo 'PIECES_DOMAIN=jaya.veridis.ma' >> .env
./deploy/backup.sh
docker compose -f docker-compose.prod.yml up -d --build
```
`gestion.veridis.ma` doit rester accessible (coupure de quelques secondes au redémarrage de Caddy).

## 3. Installer l'application pièces — dans ~/pieces (surtout pas ~/gestion)
```
cd ~ && git clone https://github.com/benmounaim12/App_Pieces_Auto.git pieces && cd pieces
cp deploy/env.production.example .env && nano .env     # DOMAIN=jaya.veridis.ma ; secrets : openssl rand -hex 24
chmod 600 .env
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml logs -f pieces   # attendre « API prête »
```
Ne pas lancer `deploy/install.sh` : il est prévu pour un serveur vierge.
La construction demande de la mémoire : ne jamais construire les deux applications en même temps (le swap de 2 Go est indispensable).

Ouvrir https://jaya.veridis.ma et se connecter avec ADMIN_EMAIL / ADMIN_PASSWORD.

## 3 bis. Charger le catalogue et le stock réels (une seule fois)
La liste du client (`liste_pieces_jaya_machine_v13.xlsx`, 01/12/2026) est déjà convertie dans `backend/data/catalogue-jaya.json` :
104 articles, 530 pièces, prix d'achat TTC convertis en HT, prix de vente = achat HT + 30 % (modifiables ensuite).
```
docker compose -f docker-compose.prod.yml exec pieces node scripts/import-catalogue-jaya.js
```
Le script refuse de tourner si la base contient déjà des articles. Les 13 points à vérifier avec le client
(prix non indiqués, références manquantes, doublons regroupés) sont listés dans `backend/data/catalogue-jaya-a-completer.txt`.
Pour une liste plus récente : écran **Pièces → Importer (Excel ou CSV)**, le fichier Excel du client se lit tel quel.

## 4. Sauvegardes (une par outil)
```
chmod +x deploy/backup.sh && ./deploy/backup.sh
(crontab -l 2>/dev/null; echo "45 2 * * * $HOME/pieces/deploy/backup.sh >> $HOME/sauvegardes-pieces.log 2>&1") | crontab -
```

## 5. Mises à jour
```
cd ~/pieces && git pull && docker compose -f docker-compose.prod.yml up -d --build
```

## Dépannage
- « network veridis_web not found » : démarrer d'abord la gestion (étape 2), qui crée ce réseau.
- Erreur 502 sur jaya.veridis.ma : `docker compose -f docker-compose.prod.yml ps` dans ~/pieces ; l'application doit être « Up ».
- Mémoire : `free -h` ; si le serveur sature, passer à 4 Go de RAM chez l'hébergeur.
