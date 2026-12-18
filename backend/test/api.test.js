import test from 'node:test';
import assert from 'node:assert/strict';
process.env.LOGIN_RATE_LIMIT = '1000';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://gestion:gestion@localhost:5432/pieces_test';
if (!/test/.test(process.env.DATABASE_URL)) throw new Error('Les tests réinitialisent la base : utilise une base dont le nom contient « test ».');
const { createApp } = await import('../src/server.js');
const { pool } = await import('../src/db.js');
const { migrate } = await import('../scripts/migrate.js');
const { seedDemo } = await import('../scripts/seed-demo.js');

let server, base;
test.before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(() => {});
  await seedDemo();
  server = createApp().listen(0); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { server.close(); await pool.end(); });

class Client {
  constructor() { this.cookie = ''; }
  async req(method, url, body) {
    const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch', cookie: this.cookie },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0];
    const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: r.status, body: json };
  }
  get(u) { return this.req('GET', u); } post(u, b) { return this.req('POST', u, b ?? {}); } put(u, b) { return this.req('PUT', u, b); } del(u) { return this.req('DELETE', u); }
}
async function login(email, pw = 'Demo2026!') {
  const c = new Client(); const r = await c.post('/api/auth/login', { email, mot_de_passe: pw });
  assert.equal(r.status, 200, 'login ' + email); c.me = r.body; return c;
}

test('connexion : mauvais mot de passe, sans session, protection CSRF', async () => {
  const c = new Client();
  assert.equal((await c.post('/api/auth/login', { email: 'gerant@exemple.ma', mot_de_passe: 'faux' })).status, 401);
  assert.equal((await c.get('/api/articles')).status, 401);
  const g = await login('gerant@exemple.ma');
  assert.equal(g.me.societe.raison_sociale, 'Pièces Démo SARL');
  const sansEntete = await fetch(base + '/api/articles', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: g.cookie }, body: '{}' });
  assert.equal(sansEntete.status, 403);
});

test('recherche d\'articles : référence interne, OEM sans tirets ni espaces, équivalence, véhicule', async () => {
  const g = await login('gerant@exemple.ma');
  const refs = async (t) => (await g.get('/api/articles?q=' + encodeURIComponent(t))).body.map((a) => a.reference);
  assert.deepEqual(await refs('fh-0001'), ['FH-0001']);
  assert.deepEqual(await refs('044650K240'), ['PF-0002']);          // OEM saisi sans tiret
  assert.deepEqual(await refs('W11102/4'), ['FH-0002']);            // équivalence Mann sans espaces
  assert.deepEqual((await refs('JCB 3CX')).sort(), ['FA-0001', 'FG-0001', 'FH-0002', 'HY-0001']);
  const alertes = (await g.get('/api/articles?alerte=1')).body.map((a) => a.reference).sort();
  assert.deepEqual(alertes, ['HY-0002', 'PF-0002']);
});

test('prix d\'achat masqués pour le commercial, visibles pour le gérant', async () => {
  const g = await login('gerant@exemple.ma'), c = await login('commercial@exemple.ma');
  const ag = (await g.get('/api/articles?q=FH-0001')).body[0], ac = (await c.get('/api/articles?q=FH-0001')).body[0];
  assert.equal(ag.prix_achat, 38); assert.equal(ac.prix_achat, undefined); assert.equal(ac.cmup, undefined);
  assert.equal(ac.prix_vente_ttc, 78);
  assert.equal((await c.get('/api/stock/valeur')).status, 403);
  assert.equal((await g.get('/api/stock/valeur')).body.valeur > 0, true);
});

test('création d\'article avec stock initial, doublon de référence refusé, droits', async () => {
  const g = await login('gerant@exemple.ma'), c = await login('commercial@exemple.ma');
  const fam = (await g.get('/api/familles')).body.find((f) => f.libelle === 'Filtration').id;
  const r = await g.post('/api/articles', { reference: 'FC-0001', designation: 'Filtre habitacle', famille_id: fam, prix_achat: 50, prix_vente_ht: 90,
    stock_initial: 7, references: [{ type: 'oem', reference: '27277-4224R' }] });
  assert.equal(r.status, 201); assert.equal(r.body.stock, 7);
  assert.equal((await g.post('/api/articles', { reference: 'fc 0001', designation: 'Doublon' })).status, 400);
  assert.equal((await c.post('/api/articles', { reference: 'X-1', designation: 'Interdit' })).status, 403);
  assert.deepEqual((await g.get('/api/articles?q=272774224R')).body.map((a) => a.reference), ['FC-0001']);
});

test('ajustement de stock : motif obligatoire, pas de stock négatif, historique', async () => {
  const g = await login('gerant@exemple.ma'), m = await login('magasin@exemple.ma'), c = await login('commercial@exemple.ma');
  const a = (await g.get('/api/articles?q=PF-0002')).body[0];
  assert.equal((await m.post('/api/stock/ajustement', { article_id: a.id, quantite: -1 })).status, 400);
  assert.equal((await m.post('/api/stock/ajustement', { article_id: a.id, quantite: -10, motif: 'Casse' })).status, 400);
  assert.equal((await c.post('/api/stock/ajustement', { article_id: a.id, quantite: -1, motif: 'Casse' })).status, 403);
  const r = await m.post('/api/stock/ajustement', { article_id: a.id, quantite: -1, motif: 'Casse' });
  assert.equal(r.status, 201); assert.equal(r.body.stock, 2);
  const mv = (await m.get('/api/stock/mouvements?article=' + a.id)).body;
  assert.deepEqual(mv.map((x) => [x.type, x.quantite, x.stock_apres]), [['ajustement', -1, 2], ['initial', 3, 3]]);
});

test('import d\'articles : création, mise à jour, erreurs par ligne', async () => {
  const g = await login('gerant@exemple.ma');
  const r = await g.post('/api/articles/import', { lignes: [
    { reference: 'IMP-1', designation: 'Rotule de direction', famille: 'Direction', marque: 'Bosch', prix_achat: 70, prix_vente_ht: 120, stock: 4, references_oem: '485200-1; 48520-0001' },
    { reference: 'FH-0001', designation: 'Filtre à huile (nouveau libellé)', prix_vente_ht: 70 },
    { reference: '', designation: 'Sans référence' },
  ] });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.crees, r.body.mis_a_jour, r.body.nb_erreurs], [1, 1, 1]);
  const a = (await g.get('/api/articles?q=485200-1')).body[0];
  assert.equal(a.reference, 'IMP-1'); assert.equal(a.stock, 4); assert.equal(a.famille, 'Direction');
  assert.equal((await g.get('/api/articles?q=FH-0001')).body[0].prix_vente_ht, 70);
});

test('clients : code automatique, ICE contrôlé, client comptoir protégé', async () => {
  const g = await login('gerant@exemple.ma');
  const r = await g.post('/api/clients', { nom: 'Transports Fès Nord', ice: '003344556000077', plafond_credit: 50000 });
  assert.equal(r.status, 201); assert.equal(r.body.code, 'CL00005'); assert.equal(r.body.solde, 0);
  assert.equal((await g.post('/api/clients', { nom: 'ICE faux', ice: '123' })).status, 400);
  const comptoir = (await g.get('/api/clients')).body[0];
  assert.equal(comptoir.type, 'comptoir');
  assert.equal((await g.del('/api/clients/' + comptoir.id)).status, 400);
});

test('rôles : le gérant est verrouillé, on ne donne pas plus de droits qu\'on en a, il reste un gérant', async () => {
  const g = await login('gerant@exemple.ma');
  const { roles } = (await g.get('/api/roles')).body;
  const gerant = roles.find((r) => r.code === 'gerant'), magasinier = roles.find((r) => r.code === 'magasinier');
  assert.equal((await g.put('/api/roles/' + gerant.id, { libelle: 'Gérant', perms: {} })).status, 403);
  const moi = (await g.get('/api/utilisateurs')).body.find((u) => u.email === 'gerant@exemple.ma');
  assert.equal((await g.put('/api/utilisateurs/' + moi.id, { nom: moi.nom, email: moi.email, role_id: magasinier.id })).status, 400);
  assert.equal((await g.del('/api/utilisateurs/' + moi.id)).status, 400);
  const journal = (await g.get('/api/journal')).body;
  assert.ok(journal.some((j) => j.entite === 'article'));
});

// ============================================================ Lots 2 à 4
const art = async (c, ref) => (await c.get('/api/articles?q=' + encodeURIComponent(ref))).body.find((a) => a.reference === ref);
const cli = async (c, nom) => (await c.get('/api/clients?q=' + encodeURIComponent(nom))).body[0];
const an = new Date().getFullYear();

test('chaîne devis → commande → BL → facture : numéros, stock, coûts, PDF', async () => {
  const g = await login('gerant@exemple.ma'), com = await login('commercial@exemple.ma'), mag = await login('magasin@exemple.ma');
  const btp = await cli(g, 'BTP'), fh2 = await art(g, 'FH-0002'), fg = await art(g, 'FG-0001');
  const dv = await com.post('/api/ventes', { type: 'devis', client_id: btp.id, lignes: [{ article_id: fh2.id, quantite: 4 }, { article_id: fg.id, quantite: 4 }] });
  assert.equal(dv.status, 201);
  assert.equal(dv.body.lignes[0].remise_pct, 8);                        // remise client par défaut
  assert.equal(dv.body.total_ht, 1306.4);                               // (4×160 + 4×195) × 0,92
  assert.equal((await mag.post('/api/ventes', { type: 'devis', client_id: btp.id, lignes: [{ article_id: fh2.id, quantite: 1 }] })).status, 403);
  const dvv = await com.post(`/api/ventes/${dv.body.id}/valider`);
  assert.equal(dvv.body.numero, `DV-${an}-00001`); assert.ok(dvv.body.echeance);
  const bc = await com.post('/api/ventes/transformer', { vers: 'commande', sources: [dv.body.id] });
  assert.equal(bc.status, 201); await com.post(`/api/ventes/${bc.body.id}/valider`);
  assert.equal((await com.post('/api/ventes/transformer', { vers: 'commande', sources: [dv.body.id] })).status, 400);   // déjà transformé
  const bl = await com.post('/api/ventes/transformer', { vers: 'bl', sources: [bc.body.id] });
  const blv = await com.post(`/api/ventes/${bl.body.id}/valider`);
  assert.equal(blv.status, 200); assert.equal(blv.body.numero, `BL-${an}-00001`);
  assert.equal((await art(g, 'FH-0002')).stock, 21);
  const fa = await com.post('/api/ventes/transformer', { vers: 'facture', sources: [bl.body.id] });
  const fav = await com.post(`/api/ventes/${fa.body.id}/valider`);
  assert.equal(fav.status, 200, JSON.stringify(fav.body));
  assert.equal(fav.body.numero, `FA-${an}-00001`);
  assert.equal(fav.body.reste, fav.body.total_ttc);
  assert.equal((await art(g, 'FH-0002')).stock, 21);                     // pas de seconde sortie
  assert.equal(fav.body.sources[0].numero, `BL-${an}-00001`);
  assert.equal((await g.get('/api/ventes/' + fa.body.id)).body.lignes[0].cout_unitaire, 95);
  assert.equal((await com.get('/api/ventes/' + fa.body.id)).body.lignes[0].cout_unitaire, undefined);
  assert.equal((await com.put('/api/ventes/' + fa.body.id, { client_id: btp.id, lignes: [] })).status, 400);   // facture validée figée
  const pdf = await fetch(base + `/api/ventes/${fa.body.id}/pdf`, { headers: { cookie: com.cookie } });
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal((await pdf.text()).slice(0, 5), '%PDF-');
});

test('facture directe : BL automatique ; stock insuffisant, prix sous l\'achat et plafond exigent une dérogation', async () => {
  const g = await login('gerant@exemple.ma'), com = await login('commercial@exemple.ma');
  const atlas = await cli(g, 'Atlas'), ferme = await cli(g, 'Oulad'), pf1 = await art(g, 'PF-0001'), el = await art(g, 'EL-0001');
  const f = await com.post('/api/ventes', { type: 'facture', client_id: atlas.id, lignes: [{ article_id: pf1.id, quantite: 2 }] });
  const v = await com.post(`/api/ventes/${f.body.id}/valider`);
  assert.equal(v.status, 200); assert.equal(v.body.sources[0].type, 'bl');
  assert.equal((await art(g, 'PF-0001')).stock, 10);
  // stock insuffisant
  const s = await com.post('/api/ventes', { type: 'bl', client_id: atlas.id, lignes: [{ article_id: el.id, quantite: 5 }] });
  const sv = await com.post(`/api/ventes/${s.body.id}/valider`);
  assert.equal(sv.status, 409); assert.match(sv.body.error, /Stock insuffisant/);
  assert.equal((await art(g, 'EL-0001')).stock, 2);                      // rien n'est sorti
  // sous le prix d'achat : commercial refusé, gérant avec dérogation accepté et tracé
  const p = await com.post('/api/ventes', { type: 'bl', client_id: atlas.id, lignes: [{ article_id: el.id, quantite: 1, prix_unitaire_ht: 1000, remise_pct: 0 }] });
  assert.equal((await com.post(`/api/ventes/${p.body.id}/valider`, { derogation: true })).status, 409);
  assert.equal((await g.post(`/api/ventes/${p.body.id}/valider`, { derogation: true })).status, 200);
  assert.ok((await g.get('/api/journal')).body.some((j) => /DÉROGATION/.test(j.libelle)));
  // plafond de crédit 20 000 Dhs
  const pl = await com.post('/api/ventes', { type: 'facture', client_id: ferme.id, lignes: [{ designation: 'Révision moteur (main-d\'œuvre)', quantite: 1, prix_unitaire_ht: 20000 }] });
  const plv = await com.post(`/api/ventes/${pl.body.id}/valider`);
  assert.equal(plv.status, 409); assert.match(plv.body.error, /Plafond/);
});

test('avoir : retour en stock, reste de la facture, montant plafonné', async () => {
  const g = await login('gerant@exemple.ma');
  const atlas = await cli(g, 'Atlas');
  const fa = (await g.get(`/api/ventes?type=facture&client=${atlas.id}`)).body[0];
  const av = await g.post('/api/ventes/transformer', { vers: 'avoir', sources: [fa.id] });
  assert.equal(av.status, 201); assert.equal(av.body.document_origine_id, fa.id);
  const ligne = av.body.lignes[0];
  await g.put('/api/ventes/' + av.body.id, { client_id: atlas.id, motif: 'Retour client, pièce non montée', lignes: [{ ...ligne, quantite: 1 }] });
  const avv = await g.post(`/api/ventes/${av.body.id}/valider`);
  assert.equal(avv.status, 200); assert.equal(avv.body.numero, `AV-${an}-00001`);
  assert.equal((await art(g, 'PF-0001')).stock, 11);
  const fa2 = (await g.get('/api/ventes/' + fa.id)).body;
  assert.equal(fa2.reste, Math.round((fa2.total_ttc - avv.body.total_ttc) * 100) / 100);
  const trop = await g.post('/api/ventes/transformer', { vers: 'avoir', sources: [fa.id] });
  assert.equal((await g.post(`/api/ventes/${trop.body.id}/valider`)).status, 400);
});

test('comptoir : caisse fermée, ticket et rendu, facture du ticket, clôture', async () => {
  const cai = await login('caisse@exemple.ma'), g = await login('gerant@exemple.ma');
  const fh1 = await art(g, 'FH-0001'), atlas = await cli(g, 'Atlas');
  const lignes = [{ article_id: fh1.id, quantite: 2 }];
  assert.equal((await cai.post('/api/comptoir/tickets', { lignes, paiements: [{ mode: 'especes' }], montant_recu: 200 })).status, 400);
  assert.equal((await cai.post('/api/comptoir/ouvrir', { fond_initial: 500 })).status, 201);
  assert.equal((await cai.post('/api/comptoir/ouvrir', { fond_initial: 500 })).status, 400);
  assert.equal((await cai.post('/api/comptoir/tickets', { lignes, paiements: [{ mode: 'especes' }], montant_recu: 100 })).status, 400);   // il manque 68
  const t = await cai.post('/api/comptoir/tickets', { lignes, paiements: [{ mode: 'especes' }], montant_recu: 200 });
  assert.equal(t.status, 201); assert.equal(t.body.total_ttc, 168); assert.equal(t.body.rendu, 32);   // FH-0001 à 70 HT depuis l'import
  assert.equal(t.body.numero, `TK-${an}-00001`);
  assert.equal((await art(g, 'FH-0001')).stock, 38);
  const t2 = await cai.post('/api/comptoir/tickets', { lignes: [{ article_id: fh1.id, quantite: 1 }], paiements: [{ mode: 'carte', montant: 84 }] });
  assert.equal(t2.status, 201);
  const s = (await cai.get('/api/comptoir/session')).body;
  assert.deepEqual([s.nb_tickets, s.total, s.par_mode.especes, s.par_mode.carte, s.especes_attendues], [2, 252, 168, 84, 668]);
  // facture sur demande pour Garage Atlas : payée, solde inchangé, pas de seconde sortie
  const soldeAvant = (await cli(g, 'Atlas')).solde;
  const f = await cai.post(`/api/comptoir/tickets/${t.body.id}/facture`, { client_id: atlas.id });
  assert.equal(f.status, 201);
  assert.equal((await cai.post(`/api/comptoir/tickets/${t.body.id}/facture`, { client_id: atlas.id })).status, 400);
  const fd = (await g.get('/api/ventes/' + f.body.id)).body;
  assert.equal(fd.reste, 0);
  assert.equal((await cli(g, 'Atlas')).solde, soldeAvant);
  assert.equal((await g.get('/api/clients')).body[0].solde, 0);          // client comptoir
  assert.equal((await art(g, 'FH-0001')).stock, 37);
  assert.equal((await cai.get('/api/comptoir/session')).body.par_mode.especes, 168);
  const clo = await cai.post('/api/comptoir/cloturer', { especes_comptees: 660 });
  assert.equal(clo.status, 200); assert.equal(clo.body.ecart, -8);
  assert.equal((await cai.get('/api/comptoir/session')).body, null);
});

test('règlements : imputation automatique, chèque en portefeuille, impayé, relevé', async () => {
  const g = await login('gerant@exemple.ma'), cpt = await login('compta@exemple.ma');
  const btp = await cli(g, 'BTP');
  const fa = (await g.get(`/api/ventes?type=facture&client=${btp.id}`)).body[0];
  assert.equal((await cpt.post('/api/reglements', { sens: 'client', client_id: btp.id, mode: 'cheque', montant: 500 })).status, 400);   // n° obligatoire
  const r = await cpt.post('/api/reglements', { sens: 'client', client_id: btp.id, mode: 'cheque', montant: 500, reference: 'CHQ 123456', banque: 'Banque Populaire' });
  assert.equal(r.status, 201); assert.equal(r.body.statut, 'en_portefeuille'); assert.equal(r.body.documents, fa.numero);
  const reste = (await g.get('/api/ventes/' + fa.id)).body.reste;
  assert.equal(reste, Math.round((fa.total_ttc - 500) * 100) / 100);
  assert.equal((await cpt.post(`/api/reglements/${r.body.id}/statut`, { statut: 'impaye' })).status, 200);
  assert.equal((await g.get('/api/ventes/' + fa.id)).body.reste, fa.total_ttc);
  const rel = (await cpt.get(`/api/clients/${btp.id}/releve`)).body;
  assert.equal(rel.solde, fa.total_ttc); assert.equal(rel.factures_ouvertes.length, 1);
  // acompte : excédent non imputé
  const ac = await cpt.post('/api/reglements', { sens: 'client', client_id: btp.id, mode: 'virement', montant: fa.total_ttc + 100 });
  assert.equal(ac.body.impute, fa.total_ttc);
  assert.equal((await cli(g, 'BTP')).solde, -100);
});

test('achats : réception avec frais d\'approche, coût moyen, facture et règlement fournisseur', async () => {
  const g = await login('gerant@exemple.ma'), mag = await login('magasin@exemple.ma');
  const four = (await g.get('/api/fournisseurs')).body.find((f) => f.nom.includes('Distri'));
  const fh1 = await art(g, 'FH-0001');                                   // stock 37 au coût moyen 38
  const cf = await mag.post('/api/achats', { type: 'commande_fournisseur', fournisseur_id: four.id, lignes: [{ article_id: fh1.id, quantite: 20, prix_unitaire_ht: 40 }] });
  assert.equal(cf.status, 201);
  await mag.post(`/api/achats/${cf.body.id}/valider`);
  const bc = await mag.get(`/api/achats/${cf.body.id}/pdf`);
  assert.equal(bc.status, 200); assert.ok(String(bc.body).startsWith('%PDF'));
  const cf2 = await mag.post('/api/achats', { type: 'commande_fournisseur', fournisseur_id: four.id, lignes: [{ article_id: fh1.id, quantite: 1, prix_unitaire_ht: 40 }] });
  await mag.post(`/api/achats/${cf2.body.id}/valider`);
  assert.equal((await g.del('/api/achats/' + cf2.body.id)).status, 400);
  const an = await g.post(`/api/achats/${cf2.body.id}/annuler`, {});
  assert.equal(an.status, 200); assert.equal(an.body.statut, 'annule');
  const br = await mag.post('/api/achats/transformer', { vers: 'reception', sources: [cf.body.id] });
  await mag.put('/api/achats/' + br.body.id, { fournisseur_id: four.id, frais_approche: 80, lignes: br.body.lignes });
  const brv = await mag.post(`/api/achats/${br.body.id}/valider`);
  assert.equal(brv.status, 200); assert.equal(brv.body.lignes[0].cout_revient, 44);          // 40 + 80/20
  const a = await art(g, 'FH-0001');
  assert.equal(a.stock, 57);
  assert.equal(a.cmup, Math.round(((37 * 38 + 20 * 44) / 57) * 10000) / 10000);
  assert.equal(a.prix_achat, 44);
  const ff = await g.post('/api/achats/transformer', { vers: 'facture_fournisseur', sources: [br.body.id] });
  assert.equal((await g.post(`/api/achats/${ff.body.id}/valider`)).status, 400);              // n° fournisseur obligatoire
  await g.put('/api/achats/' + ff.body.id, { fournisseur_id: four.id, numero_fournisseur: 'DFM-8812', lignes: ff.body.lignes });
  const ffv = await g.post(`/api/achats/${ff.body.id}/valider`);
  assert.equal(ffv.status, 200); assert.equal(ffv.body.reste, 960);
  assert.equal((await art(g, 'FH-0001')).stock, 57);                     // pas de seconde entrée
  const rg = await g.post('/api/reglements', { sens: 'fournisseur', fournisseur_id: four.id, mode: 'virement', montant: 960 });
  assert.equal(rg.status, 201);
  assert.equal((await g.get('/api/achats/' + ff.body.id)).body.reste, 0);
  assert.equal((await g.get('/api/fournisseurs')).body.find((f) => f.id === four.id).solde, 0);
});

test('inventaire et tableau de bord', async () => {
  const g = await login('gerant@exemple.ma'), com = await login('commercial@exemple.ma');
  const mo = await art(g, 'MO-0001');
  const inv = await g.post('/api/stock/inventaire', { motif: 'Inventaire annuel', lignes: [{ article_id: mo.id, quantite_comptee: 13 }] });
  assert.equal(inv.status, 201); assert.equal(inv.body.ecarts[0].ecart, -2);
  assert.equal((await art(g, 'MO-0001')).stock, 13);
  const tb = (await g.get('/api/tableau-de-bord')).body;
  // CA : facture BTP + facture directe Atlas + BL dérogation non facturé exclu + tickets (le ticket facturé compte une fois) − avoir
  const docs = (await g.get('/api/ventes?statut=valide')).body;
  const factTicket = docs.find((d) => d.type === 'facture' && /ticket/.test(d.notes || ''));
  const attendu = docs.filter((d) => ['facture', 'ticket', 'avoir'].includes(d.type) && d.id !== factTicket.id)
    .reduce((s, d) => s + (d.type === 'avoir' ? -1 : 1) * d.total_ht, 0);
  assert.equal(tb.ca_ht, Math.round(attendu * 100) / 100);
  assert.equal(tb.tickets, 2);
  assert.ok(tb.marge > 0); assert.equal(tb.mensuel.length, 12);
  assert.ok(tb.alertes.some((a) => a.reference === 'HY-0002'));
  const tc = (await com.get('/api/tableau-de-bord')).body;
  assert.equal(tc.marge, null); assert.equal(tc.valeur_stock, null);
});

test('location : parc, sortie, facture intermédiaire, retour avec facture finale (série FL), caution', async () => {
  const g = await login('gerant@exemple.ma'), mag = await login('magasin@exemple.ma');
  const client = (await g.get('/api/clients')).body.find((c) => c.type !== 'comptoir');
  assert.equal((await mag.post('/api/engins', { code: 'X', designation: 'X' })).status, 403);
  const e = await g.post('/api/engins', { code: 'PEL-01', designation: 'Mini-pelle 3,5 t', marque: 'Kubota', compteur_heures: 1200, tarif_jour: 1500, tarif_heure: 200, tarif_operateur_jour: 300, caution_defaut: 10000 });
  assert.equal(e.status, 201); assert.equal(e.body.statut, 'disponible');
  assert.equal((await g.post('/api/engins', { code: 'pel-01', designation: 'Doublon' })).status, 400);

  // tarif à la journée avec opérateur et transport
  const c = await g.post('/api/contrats', { client_id: client.id, engin_id: e.body.id, mode_tarif: 'jour', avec_operateur: true, transport_ht: 800,
    date_sortie: '2026-03-01', date_retour_prevue: '2026-03-20', chantier: 'Lotissement Al Amal', caution_mode: 'cheque', caution_reference: 'CH 4411' });
  assert.equal(c.status, 201); assert.equal(c.body.prix_unitaire, 1500); assert.equal(c.body.caution_montant, 10000); assert.equal(c.body.prix_operateur_jour, 300);
  const s = await g.post(`/api/contrats/${c.body.id}/sortie`, {});
  assert.equal(s.status, 200); assert.match(s.body.numero, /^CL-2026-\d{5}$/); assert.equal(s.body.caution_statut, 'encaissee'); assert.equal(s.body.compteur_sortie, 1200);
  assert.equal((await g.get('/api/engins/' + e.body.id)).body.statut, 'loue');
  // un second contrat sur le même engin ne peut pas sortir
  const c2 = await g.post('/api/contrats', { client_id: client.id, engin_id: e.body.id, date_sortie: '2026-03-05' });
  assert.equal((await g.post(`/api/contrats/${c2.body.id}/sortie`, {})).status, 400);
  // l'atelier refuse un engin loué
  assert.equal((await g.post('/api/ordres', { pour: 'parc', engin_id: e.body.id, panne: 'vidange' })).status, 400);

  // facture intermédiaire du 1er au 10 mars : 10 jours de location + 10 jours d'opérateur
  const f1 = await g.post(`/api/contrats/${c.body.id}/facturer`, { au: '2026-03-10' });
  assert.equal(f1.status, 201);
  const d1 = (await g.get('/api/ventes/' + f1.body.document_id)).body;
  assert.equal(d1.activite, 'location'); assert.equal(d1.total_ht, 10 * 1500 + 10 * 300); assert.equal(d1.contrat.numero, s.body.numero);
  // une seconde facture attend la validation de la première
  assert.equal((await g.post(`/api/contrats/${c.body.id}/facturer`, { au: '2026-03-12' })).status, 400);
  const v1 = await g.post(`/api/ventes/${d1.id}/valider`, {});
  assert.equal(v1.status, 200); assert.match(v1.body.numero, /^FL-2026-\d{5}$/);

  // retour le 15 mars : facture finale (11 → 15 = 5 jours) + transport + carburant
  const r = await g.post(`/api/contrats/${c.body.id}/retour`, { date_retour: '2026-03-15', compteur_retour: 1262.5, carburant_ht: 450, etat_retour: 'RAS' });
  assert.equal(r.status, 200); assert.equal(r.body.contrat.statut, 'clos');
  const d2 = (await g.get('/api/ventes/' + r.body.document_id)).body;
  assert.equal(d2.total_ht, 5 * 1500 + 5 * 300 + 800 + 450);
  assert.equal((await g.post(`/api/contrats/${c.body.id}/facturer`, { au: '2026-03-20' })).status, 400);   // contrat clos
  const v2 = await g.post(`/api/ventes/${d2.id}/valider`, {});
  assert.match(v2.body.numero, /^FL-2026-\d{5}$/);
  const eng = (await g.get('/api/engins/' + e.body.id)).body;
  assert.equal(eng.statut, 'disponible'); assert.equal(eng.compteur_heures, 1262.5);
  assert.equal(eng.rentabilite.ca_ht, 15 * 1500 + 15 * 300 + 800 + 450);
  // caution restituée
  const cau = await g.post(`/api/contrats/${c.body.id}/caution`, { statut: 'restituee' });
  assert.equal(cau.body.caution_statut, 'restituee');
  assert.equal((await g.post(`/api/contrats/${c.body.id}/caution`, { statut: 'retenue' })).status, 400);
  // contrat PDF
  const pdf = await fetch(base + `/api/contrats/${c.body.id}/pdf`, { headers: { cookie: g.cookie, 'X-Requested-With': 'fetch' } });
  assert.equal(pdf.status, 200); assert.equal(pdf.headers.get('content-type'), 'application/pdf');

  // tarif horaire avec minimum de 5 h par jour : 3 jours, compteur +12 h → 15 h facturées
  await g.del('/api/contrats/' + c2.body.id);
  const ch = await g.post('/api/contrats', { client_id: client.id, engin_id: e.body.id, mode_tarif: 'heure', minimum_heures_jour: 5, date_sortie: '2026-04-01', caution_montant: 0 });
  assert.equal(ch.body.prix_unitaire, 200);
  await g.post(`/api/contrats/${ch.body.id}/sortie`, {});
  assert.equal((await g.post(`/api/contrats/${ch.body.id}/retour`, { date_retour: '2026-04-03' })).status, 400);   // compteur obligatoire
  const rh = await g.post(`/api/contrats/${ch.body.id}/retour`, { date_retour: '2026-04-03', compteur_retour: 1274.5 });
  assert.equal(rh.status, 200);
  assert.equal((await g.get('/api/ventes/' + rh.body.document_id)).body.total_ht, 15 * 200);
  // la facture brouillon supprimée libère la période ; la refacturation reste possible après retour ? non : contrat clos
  const liste = (await g.get('/api/ventes?activite=location')).body;
  assert.ok(liste.length >= 3 && liste.every((d) => d.activite === 'location'));
});

test('atelier : pièces sur le stock du magasin, main-d\'œuvre, facture FT, parc et annulation', async () => {
  const g = await login('gerant@exemple.ma'), com = await login('commercial@exemple.ma');
  await g.put('/api/parametres', { ...(await g.get('/api/parametres')).body, taux_horaire_atelier: 250, cout_horaire_atelier: 90 });
  const client = (await g.get('/api/clients')).body.find((c) => c.type !== 'comptoir');
  const fh = await art(g, 'FH-0001'); const stock0 = fh.stock;
  assert.equal((await com.post('/api/ordres', { client_id: client.id, vehicule: 'X' })).status, 403);
  assert.equal((await g.post('/api/ordres', { client_id: client.id })).status, 400);                  // engin du client à décrire
  const o = await g.post('/api/ordres', { pour: 'client', client_id: client.id, vehicule: 'Chargeuse CAT 950H', immatriculation: '12345-A-6', compteur: 8400, panne: 'Fuite hydraulique' });
  assert.equal(o.status, 201); assert.match(o.body.numero, /^OR-\d{4}-\d{5}$/); assert.equal(o.body.taux_horaire_ht, 250);
  // pièce : sortie immédiate du stock
  const l1 = await g.post(`/api/ordres/${o.body.id}/lignes`, { nature: 'piece', article_id: fh.id, quantite: 2 });
  assert.equal(l1.status, 201); assert.equal(l1.body.statut, 'en_cours');
  assert.equal((await art(g, 'FH-0001')).stock, stock0 - 2);
  assert.equal((await g.post(`/api/ordres/${o.body.id}/lignes`, { nature: 'piece', article_id: fh.id, quantite: 100000 })).status, 409);
  // main-d'œuvre au taux de l'atelier
  const l2 = await g.post(`/api/ordres/${o.body.id}/lignes`, { nature: 'main_oeuvre', quantite: 3, designation: 'Remplacement flexibles' });
  const mo = l2.body.lignes.find((l) => l.nature === 'main_oeuvre');
  assert.equal(mo.prix_unitaire_ht, 250); assert.equal(mo.cout_unitaire, 90);
  // pièce retirée : retour en stock
  const l3 = await g.post(`/api/ordres/${o.body.id}/lignes`, { nature: 'piece', article_id: fh.id, quantite: 1 });
  const p3 = l3.body.lignes.filter((l) => l.nature === 'piece').pop();
  await g.del(`/api/ordres/${o.body.id}/lignes/${p3.id}`);
  assert.equal((await art(g, 'FH-0001')).stock, stock0 - 2);
  // facturation : il faut terminer d'abord
  assert.equal((await g.post(`/api/ordres/${o.body.id}/facturer`)).status, 400);
  assert.equal((await g.post(`/api/ordres/${o.body.id}/statut`, { statut: 'termine', travaux: 'Flexibles remplacés' })).status, 200);
  const f = await g.post(`/api/ordres/${o.body.id}/facturer`);
  assert.equal(f.status, 201); assert.equal(f.body.ordre.statut, 'facture');
  const d = (await g.get('/api/ventes/' + f.body.document_id)).body;
  assert.equal(d.activite, 'atelier'); assert.equal(d.lignes.length, 2); assert.equal(d.ordre.numero, o.body.numero);
  // supprimer le brouillon rouvre l'ordre ; refacturer puis valider : série FT, pas de seconde sortie de stock
  await g.del('/api/ventes/' + d.id);
  assert.equal((await g.get('/api/ordres/' + o.body.id)).body.statut, 'termine');
  const f2 = await g.post(`/api/ordres/${o.body.id}/facturer`);
  const v = await g.post(`/api/ventes/${f2.body.document_id}/valider`, {});
  assert.equal(v.status, 200); assert.match(v.body.numero, /^FT-\d{4}-\d{5}$/);
  assert.equal((await art(g, 'FH-0001')).stock, stock0 - 2);
  assert.ok(v.body.lignes.find((l) => l.article_id).cout_unitaire > 0);
  assert.equal((await g.post(`/api/ordres/${o.body.id}/lignes`, { nature: 'divers', designation: 'x', quantite: 1, prix_unitaire_ht: 1 })).status, 400);   // facturé : figé
  // avoir sur facture atelier : série AT, sans retour en stock par défaut
  const av = await g.post('/api/ventes/transformer', { vers: 'avoir', sources: [v.body.id] });
  assert.equal(av.body.activite, 'atelier'); assert.equal(av.body.retour_stock, false);
  const avv = await g.post(`/api/ventes/${av.body.id}/valider`, {});
  assert.match(avv.body.numero, /^AT-\d{4}-\d{5}$/);
  assert.equal((await art(g, 'FH-0001')).stock, stock0 - 2);

  // engin du parc : pas de facture, coût suivi sur la fiche
  const e = (await g.get('/api/engins')).body[0];
  const op = await g.post('/api/ordres', { pour: 'parc', engin_id: e.id, panne: 'Vidange 1250 h' });
  assert.equal((await g.get('/api/engins/' + e.id)).body.statut, 'atelier');
  await g.post(`/api/ordres/${op.body.id}/lignes`, { nature: 'piece', article_id: fh.id, quantite: 1 });
  await g.post(`/api/ordres/${op.body.id}/lignes`, { nature: 'main_oeuvre', quantite: 2 });
  await g.post(`/api/ordres/${op.body.id}/statut`, { statut: 'termine' });
  assert.equal((await g.post(`/api/ordres/${op.body.id}/facturer`)).status, 400);
  const fiche = (await g.get('/api/engins/' + e.id)).body;
  assert.equal(fiche.statut, 'disponible');
  assert.equal(fiche.rentabilite.cout_atelier, Math.round((fh.cmup + 2 * 90) * 100) / 100);
  // annulation : pièces remises en stock
  const oa = await g.post('/api/ordres', { pour: 'client', client_id: client.id, vehicule: 'Tracteur' });
  await g.post(`/api/ordres/${oa.body.id}/lignes`, { nature: 'piece', article_id: fh.id, quantite: 3 });
  const avant = (await art(g, 'FH-0001')).stock;
  await g.post(`/api/ordres/${oa.body.id}/annuler`, { motif: 'Client a renoncé' });
  assert.equal((await art(g, 'FH-0001')).stock, avant + 3);
  const mvts = (await g.get('/api/stock/mouvements?article=' + fh.id)).body;
  assert.ok(mvts.some((m) => m.type === 'atelier' && m.document_vente === o.body.numero));
  // PDF de l'ordre et tableau de bord par activité
  const pdf = await fetch(base + `/api/ordres/${o.body.id}/pdf`, { headers: { cookie: g.cookie, 'X-Requested-With': 'fetch' } });
  assert.equal(pdf.status, 200);
  const tb = (await g.get('/api/tableau-de-bord?du=2026-01-01&au=2026-12-31')).body;
  assert.ok(tb.par_activite.location > 0);
  // commercial : pas de coût horaire ni de coût des lignes
  const oc = (await com.get('/api/contrats')).body;
  assert.ok(Array.isArray(oc));
});

test('facture d\'atelier : une pièce ajoutée directement sur la facture sort du stock à la validation', async () => {
  const g = await login('gerant@exemple.ma');
  const client = (await g.get('/api/clients')).body.find((c) => c.type !== 'comptoir');
  const fh = await art(g, 'FH-0001'), s0 = fh.stock;
  const o = await g.post('/api/ordres', { client_id: client.id, vehicule: 'Niveleuse' });
  await g.post(`/api/ordres/${o.body.id}/lignes`, { nature: 'piece', article_id: fh.id, quantite: 1 });
  await g.post(`/api/ordres/${o.body.id}/statut`, { statut: 'termine' });
  const f = (await g.post(`/api/ordres/${o.body.id}/facturer`)).body;
  const d = (await g.get('/api/ventes/' + f.document_id)).body;
  const lignes = d.lignes.map((l) => ({ ...l, quantite: l.article_id ? 3 : l.quantite }));   // 3 facturées, 1 posée sur l'ordre
  assert.equal((await g.put('/api/ventes/' + d.id, { client_id: d.client_id, lignes })).status, 200);
  assert.equal((await g.post(`/api/ventes/${d.id}/valider`, {})).status, 200);
  assert.equal((await art(g, 'FH-0001')).stock, s0 - 3);
});

test('banque : virement client sur le compte, chèque remis puis impayé, frais, virement vers la caisse, rapprochement', async () => {
  const g = await login('gerant@exemple.ma'), com = await login('commercial@exemple.ma');
  assert.equal((await com.get('/api/banque/comptes')).status, 403);
  const bq = (await g.post('/api/banque/comptes', { nom: 'BMCE — compte courant', banque: 'BMCE', solde_initial: 100000, date_solde_initial: '2026-01-01', principal: true })).body;
  const caisse = (await g.post('/api/banque/comptes', { type: 'caisse', nom: 'Caisse magasin', solde_initial: 0, date_solde_initial: '2026-01-01' })).body;
  assert.equal(bq.solde, 100000);
  const client = (await g.get('/api/clients')).body.find((c) => c.type !== 'comptoir');
  // virement reçu : crédité tout de suite
  const v = await g.post('/api/reglements', { sens: 'client', client_id: client.id, mode: 'virement', montant: 1200, compte_id: bq.id, reference: 'VIR-88' });
  assert.equal(v.status, 201); assert.equal(v.body.compte_nom, 'BMCE — compte courant');
  // chèque : en portefeuille, rien en banque ; remis : crédité ; impayé : débité en retour
  const ch = (await g.post('/api/reglements', { sens: 'client', client_id: client.id, mode: 'cheque', montant: 500, reference: '7781', compte_id: bq.id })).body;
  let c1 = (await g.get('/api/banque/comptes')).body.find((c) => c.id === bq.id);
  assert.equal(c1.solde, 101200);
  await g.post(`/api/reglements/${ch.id}/statut`, { statut: 'encaisse', compte_id: bq.id });
  assert.equal((await g.get('/api/banque/comptes')).body.find((c) => c.id === bq.id).solde, 101700);
  await g.post(`/api/reglements/${ch.id}/statut`, { statut: 'impaye' });
  const ops = (await g.get(`/api/banque/operations?compte=${bq.id}`)).body;
  assert.ok(ops.operations.some((o) => o.nature === 'impaye' && o.sens === 'debit' && o.montant === 500));
  assert.equal(ops.cloture, 101200);
  // frais de tenue de compte, virement vers la caisse
  await g.post('/api/banque/operations', { compte_id: bq.id, nature: 'frais_bancaires', montant: 60, date_operation: '2026-11-30' });
  await g.post('/api/banque/operations', { compte_id: bq.id, nature: 'virement_interne', compte_destination_id: caisse.id, montant: 2000, date_operation: '2026-12-01' });
  const cs = (await g.get('/api/banque/comptes')).body;
  assert.equal(cs.find((c) => c.id === bq.id).solde, 101200 - 60 - 2000);
  assert.equal(cs.find((c) => c.id === caisse.id).solde, 2000);
  // rapprochement : le virement client rapproché ne peut plus être supprimé
  const opV = (await g.get(`/api/banque/operations?compte=${bq.id}`)).body.operations.find((o) => o.reglement_id === v.body.id);
  assert.equal((await g.post('/api/banque/rapprocher', { ids: [opV.id], releve: 'Relevé 11' })).status, 200);
  assert.equal((await g.del('/api/reglements/' + v.body.id)).status, 400);
  assert.equal((await g.get('/api/banque/comptes')).body.find((c) => c.id === bq.id).solde_rapproche, 101200);
});

test('photos des engins et logos des marques', async () => {
  const g = await login('gerant@exemple.ma'), com = await login('commercial@exemple.ma');
  const e = (await g.post('/api/engins', { code: 'PH-01', designation: 'Engin photo', marque: 'MarqueTest', categorie: 'Pelle' })).body;
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  assert.equal((await com.put(`/api/engins/${e.id}/photo`, { image: png })).status, 403);
  assert.equal((await g.put(`/api/engins/${e.id}/photo`, { image: 'data:text/html;base64,PGI+' })).status, 400);
  assert.equal((await g.put(`/api/engins/${e.id}/photo`, { image: png })).status, 200);
  assert.equal((await g.put('/api/marques-engin/logo', { nom: 'MarqueTest', image: png })).status, 200);
  const x = (await g.get('/api/engins/' + e.id)).body;
  assert.ok(x.photo_maj); assert.ok(x.logo_maj);
  const r = await fetch(base + `/api/engins/${e.id}/photo`, { headers: { cookie: g.cookie, 'X-Requested-With': 'fetch' } });
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png');
  const l = await fetch(base + '/api/marques-engin/marquetest/logo', { headers: { cookie: g.cookie, 'X-Requested-With': 'fetch' } });
  assert.equal(l.status, 200);
});

test("portail groupe : synthèse en lecture seule protégée par jeton", async () => {
  const url = base + "/api/groupe/synthese";
  delete process.env.GROUPE_TOKEN;
  assert.equal((await fetch(url)).status, 404);
  process.env.GROUPE_TOKEN = "jeton_de_test_0123456789abcdef0123456789";
  assert.equal((await fetch(url, { headers: { Authorization: "Bearer mauvais" } })).status, 401);
  const r = await fetch(url, { headers: { Authorization: "Bearer " + process.env.GROUPE_TOKEN } });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(typeof d.tresorerie.total, "number");
  assert.equal(d.mensuel.length, 12);
  assert.ok(Array.isArray(d.alertes) && Array.isArray(d.indicateurs));
  assert.equal(typeof d.encours_clients.total, "number");
  delete process.env.GROUPE_TOKEN;
});

test("connexion directe depuis JIM Cockpit : laissez-passer signé, lié au domaine, à usage unique", async () => {
  const { createHmac, randomBytes } = await import("node:crypto");
  const SECRET = "jeton_de_test_0123456789abcdef0123456789";
  process.env.GROUPE_TOKEN = SECRET;
  const host = new URL(base).host;
  const jeton = (email, h = host, exp = Date.now() + 60000) => {
    const charge = Buffer.from(JSON.stringify({ email, exp, n: randomBytes(8).toString("hex") })).toString("base64url");
    const cle = createHmac("sha256", SECRET).update("sso|" + h).digest();
    return charge + "." + createHmac("sha256", cle).update(charge).digest("base64url");
  };
  const url = (j, suite = "/banque") => base + "/api/auth/sso?jeton=" + j + "&suite=" + encodeURIComponent(suite);
  const j = jeton("gerant@exemple.ma");
  const r = await fetch(url(j), { redirect: "manual" });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "/banque");
  const cookie = r.headers.get("set-cookie").split(";")[0];
  assert.equal((await fetch(base + "/api/auth/me", { headers: { cookie } })).status, 200);
  assert.equal((await fetch(url(j), { redirect: "manual" })).status, 400, "usage unique");
  assert.equal((await fetch(url(jeton("gerant@exemple.ma", "autre.domaine.ma")), { redirect: "manual" })).status, 400, "lié au domaine");
  assert.equal((await fetch(url(jeton("gerant@exemple.ma", host, Date.now() - 1000)), { redirect: "manual" })).status, 400, "expiré");
  assert.equal((await fetch(url(jeton("inconnu@exemple.ma")), { redirect: "manual" })).status, 400);
  const ext = await fetch(url(jeton("gerant@exemple.ma"), "//evil.com"), { redirect: "manual" });
  assert.equal(ext.headers.get("location"), "/");
  delete process.env.GROUPE_TOKEN;
  assert.equal((await fetch(url(jeton("gerant@exemple.ma")), { redirect: "manual" })).status, 400, "désactivé sans GROUPE_TOKEN");
});

test('registre de caisse : recettes et dépenses, solde courant, catégories, visa, droits', async () => {
  const g = await login('gerant@exemple.ma'), c = await login('commercial@exemple.ma');
  const auj = new Date().toISOString().slice(0, 10);
  const debut = auj.slice(0, 8) + '01';
  assert.equal((await g.put('/api/caisse/ouverture', { solde: 1000, date: debut })).status, 200);
  const cats = (await g.get('/api/caisse/categories')).body;
  const carburant = cats.find((x) => x.libelle === 'Carburant'), encaissement = cats.find((x) => x.libelle === 'Encaissement client');
  const r1 = await g.post('/api/caisse', { date_ecriture: debut, sens: 'recette', montant: 500, libelle: 'Règlement Ste X', categorie_id: encaissement.id, tiers: 'Ste X' });
  assert.equal(r1.status, 201, JSON.stringify(r1.body));
  const r2 = await g.post('/api/caisse', { date_ecriture: auj, sens: 'depense', montant: 300, libelle: 'Gasoil camion', categorie_id: carburant.id, mode: 'especes' });
  assert.equal(r2.status, 201);
  assert.equal((await g.post('/api/caisse', { date_ecriture: auj, sens: 'recette', montant: 10, libelle: 'X', categorie_id: carburant.id })).status, 400, 'catégorie de l\'autre sens');
  assert.equal((await g.post('/api/caisse', { date_ecriture: '2000-01-01', sens: 'recette', montant: 10, libelle: 'X' })).status, 400, 'avant l\'ouverture');
  let reg = (await g.get(`/api/caisse?du=${debut}&au=${auj}`)).body;
  assert.equal(reg.solde_actuel, 1200); assert.equal(reg.recettes, 500); assert.equal(reg.depenses, 300);
  assert.equal(reg.ecritures.at(-1).solde, 1200); assert.equal(reg.a_valider, 2);
  // droits : le commercial n'a pas accès au registre
  assert.equal((await c.get('/api/caisse')).status, 403);
  // visa : une opération validée n'est plus modifiable
  assert.equal((await g.post('/api/caisse/valider', { ids: [r2.body.id] })).status, 200);
  assert.equal((await g.put('/api/caisse/' + r2.body.id, { date_ecriture: auj, sens: 'depense', montant: 350, libelle: 'Gasoil' })).status, 400);
  assert.equal((await g.del('/api/caisse/' + r2.body.id)).status, 400);
  assert.equal((await g.post(`/api/caisse/${r2.body.id}/devalider`)).status, 200);
  assert.equal((await g.put('/api/caisse/' + r2.body.id, { date_ecriture: auj, sens: 'depense', montant: 350, libelle: 'Gasoil camion' })).status, 200);
  reg = (await g.get('/api/caisse')).body;
  assert.equal(reg.solde_actuel, 1150);
  assert.equal((await g.del('/api/caisse/' + r1.body.id)).status, 200);
  // catégorie ajoutée
  assert.equal((await g.post('/api/caisse/categories', { sens: 'depense', libelle: 'Pourboires' })).status, 201);
  assert.equal((await g.post('/api/caisse/categories', { sens: 'depense', libelle: 'pourboires' })).status, 400);
});
