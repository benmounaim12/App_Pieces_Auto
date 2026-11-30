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
