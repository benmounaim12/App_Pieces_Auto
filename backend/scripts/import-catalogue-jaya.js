// Charge en production le catalogue et le stock réels de JAYA Machines (liste du 01/12/2026).
// À lancer une seule fois, sur une base sans articles :
//   docker compose -f docker-compose.prod.yml exec pieces node scripts/import-catalogue-jaya.js
import { pool } from '../src/db.js';
import { migrate } from './migrate.js';
import { chargerCatalogueJaya } from './seed-demo.js';

await migrate(() => {});
const c = await pool.connect();
try {
  const n = (await c.query('SELECT count(*)::int AS n FROM articles')).rows[0].n;
  if (n > 0) { console.error(`La base contient déjà ${n} article(s) : import annulé (utiliser l'import Excel de l'écran Pièces).`); process.exitCode = 1; }
  else {
    const gerant = (await c.query(`SELECT u.id FROM utilisateurs u JOIN roles r ON r.id = u.role_id WHERE r.code = 'gerant' ORDER BY u.cree_le LIMIT 1`)).rows[0];
    if (!gerant) throw new Error('Crée d\'abord le compte gérant (ADMIN_EMAIL / ADMIN_PASSWORD).');
    await c.query('BEGIN');
    const nb = await chargerCatalogueJaya(c, gerant.id);
    await c.query('COMMIT');
    console.log(`${nb} articles importés avec leur stock au 01/12/2026. Points à compléter : data/catalogue-jaya-a-completer.txt`);
  }
} catch (e) { await c.query('ROLLBACK').catch(() => {}); console.error(e.message); process.exitCode = 1; }
finally { c.release(); await pool.end(); }
