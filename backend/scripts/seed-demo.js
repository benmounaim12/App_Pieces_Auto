// Données fictives de démonstration (mot de passe commun : DEMO_PASSWORD, par défaut Demo2026!)
import { fileURLToPath } from 'node:url';
import { pool } from '../src/db.js';
import { hash } from '../src/auth.js';
import { migrate } from './migrate.js';
import { historiqueDemo } from './historique-demo.js';

// historique : ajoute douze mois d'activité fictive (désactivé pour les tests automatiques)
export async function seedDemo({ historique = false } = {}) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`UPDATE parametres_societe SET raison_sociale = 'Pièces Démo SARL', adresse = '12, zone industrielle', ville = 'Fès',
      telephone = '05 35 00 00 00', ice = '000000000000000', identifiant_fiscal = '00000000', rc = '00000', patente = '00000000' WHERE id = 1`);
    const h = await hash(process.env.DEMO_PASSWORD || 'Demo2026!');
    for (const [nom, email, role, tri] of [['Gérant Démo', 'gerant@exemple.ma', 'gerant', 'GER'], ['Commercial Démo', 'commercial@exemple.ma', 'commercial', 'COM'],
      ['Caissier Démo', 'caisse@exemple.ma', 'caissier', 'CAI'], ['Magasinier Démo', 'magasin@exemple.ma', 'magasinier', 'MAG'], ['Comptable Démo', 'compta@exemple.ma', 'comptable', 'CPT']])
      await c.query(`INSERT INTO utilisateurs (nom, email, mot_de_passe, trigramme, role_id) SELECT $1,$2,$3,$4,id FROM roles WHERE code = $5`, [nom, email, h, tri, role]);
    const gerant = (await c.query(`SELECT id FROM utilisateurs WHERE email = 'gerant@exemple.ma'`)).rows[0].id;

    const fam = {}, mar = {}, veh = {};
    for (const f of ['Filtration', 'Freinage', 'Moteur', 'Hydraulique', 'Transmission', 'Électricité'])
      fam[f] = (await c.query('INSERT INTO familles (libelle) VALUES ($1) RETURNING id', [f])).rows[0].id;
    for (const m of ['Bosch', 'Mann-Filter', 'Fleetguard', 'Valeo', 'Origine constructeur'])
      mar[m] = (await c.query('INSERT INTO marques (libelle) VALUES ($1) RETURNING id', [m])).rows[0].id;
    for (const [k, cat, marque, modele, motor] of [['logan', 'auto', 'Dacia', 'Logan', '1.5 dCi'], ['hilux', 'utilitaire', 'Toyota', 'Hilux', '2.5 D-4D'],
      ['jcb', 'engin_tp', 'JCB', '3CX', 'Dieselmax 4.4'], ['cat', 'engin_tp', 'Caterpillar', '320D', 'C6.4'], ['mf', 'agricole', 'Massey Ferguson', '375', 'Perkins 4.236']])
      veh[k] = (await c.query('INSERT INTO vehicules (categorie, marque, modele, motorisation) VALUES ($1,$2,$3,$4) RETURNING id', [cat, marque, modele, motor])).rows[0].id;

    const articles = [
      ['FH-0001', 'Filtre à huile', 'Filtration', 'Mann-Filter', 38, 65, 40, 10, ['8200768913'], ['logan']],
      ['FH-0002', 'Filtre à huile moteur', 'Filtration', 'Fleetguard', 95, 160, 25, 6, ['320/04133', 'LF16015'], ['jcb']],
      ['FG-0001', 'Filtre à gasoil', 'Filtration', 'Fleetguard', 120, 195, 18, 5, ['32/925869'], ['jcb']],
      ['FA-0001', 'Filtre à air extérieur', 'Filtration', 'Origine constructeur', 410, 620, 6, 2, ['32/917302'], ['jcb']],
      ['PF-0001', 'Jeu de plaquettes avant', 'Freinage', 'Bosch', 160, 260, 12, 4, ['410602286R'], ['logan']],
      ['PF-0002', 'Jeu de plaquettes avant', 'Freinage', 'Valeo', 290, 450, 3, 4, ['04465-0K240'], ['hilux']],
      ['HY-0001', 'Joint de vérin hydraulique (kit)', 'Hydraulique', 'Origine constructeur', 540, 850, 4, 2, ['991/00106'], ['jcb']],
      ['HY-0002', 'Flexible hydraulique 1/2"', 'Hydraulique', 'Origine constructeur', 180, 320, 0, 3, [], ['cat']],
      ['MO-0001', 'Courroie d\'alternateur', 'Moteur', 'Bosch', 85, 150, 15, 5, ['2440830'], ['mf']],
      ['EL-0001', 'Démarreur 12V', 'Électricité', 'Valeo', 1450, 2100, 2, 1, ['2873K405'], ['mf']],
    ];
    for (const [ref, des, f, m, pa, pv, stock, min, oem, vs] of articles) {
      const id = (await c.query(`INSERT INTO articles (reference, designation, famille_id, marque_id, prix_achat, cmup, prix_vente_ht, stock_min, emplacement)
        VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8) RETURNING id`, [ref, des, fam[f], mar[m], pa, pv, min, 'A' + Math.ceil(Math.random() * 9)])).rows[0].id;
      for (const o of oem) await c.query(`INSERT INTO article_references (article_id, type, reference) VALUES ($1,'oem',$2)`, [id, o]);
      for (const v of vs) await c.query('INSERT INTO article_compatibilites (article_id, vehicule_id) VALUES ($1,$2)', [id, veh[v]]);
      if (stock) await c.query(`INSERT INTO mouvements_stock (article_id, type, quantite, cout_unitaire, motif, utilisateur_id) VALUES ($1,'initial',$2,$3,'Stock initial',$4)`, [id, stock, pa, gerant]);
    }
    const lien = (await c.query(`SELECT id FROM articles WHERE reference = 'FH-0002'`)).rows[0].id;
    await c.query(`INSERT INTO article_references (article_id, type, reference, marque) VALUES ($1,'equivalent','W 11 102/4','Mann-Filter')`, [lien]);

    for (const [i, [nom, type, ice, ville, plafond, remise]] of [['Garage Atlas', 'professionnel', '001122334000055', 'Fès', 30000, 5],
      ['BTP Saïss Travaux', 'professionnel', '002233445000066', 'Meknès', 150000, 8], ['Ferme Oulad Ali', 'professionnel', null, 'Sefrou', 20000, 3],
      ['M. Karim Benali', 'particulier', null, 'Fès', null, 0]].entries())
      await c.query('INSERT INTO clients (code, type, nom, ice, ville, plafond_credit, remise_defaut, delai_paiement_j) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        ['CL' + String(i + 1).padStart(5, '0'), type, nom, ice, ville, plafond, remise, type === 'professionnel' ? 30 : 0]);
    for (const [i, [nom, ville, pays]] of [['Distri Filtres Maroc', 'Casablanca', 'Maroc'], ['Engins Parts Europe', 'Valence', 'Espagne']].entries())
      await c.query('INSERT INTO fournisseurs (code, nom, ville, pays, delai_paiement_j) VALUES ($1,$2,$3,$4,60)', ['FR' + String(i + 1).padStart(5, '0'), nom, ville, pays]);
    if (historique) await historiqueDemo(c);
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  migrate().then(() => seedDemo({ historique: process.env.DEMO_HISTORIQUE !== 'false' })).then(() => { console.log('Données de démonstration chargées (mot de passe : Demo2026!).'); return pool.end(); })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
