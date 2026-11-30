import { Router } from 'express';
import { q, tx } from '../db.js';
import { wrap, bad, notFound, str, isUuid } from '../util.js';
import { need, can } from '../perms.js';
import { journaliser } from '../audit.js';

export const stockRouter = Router();

const TYPES = { initial: 'Stock initial', reception: 'Réception fournisseur', livraison: 'Bon de livraison', ticket: 'Ticket comptoir', avoir: 'Avoir (retour)', ajustement: 'Ajustement', inventaire: 'Inventaire' };

stockRouter.get('/stock/mouvements', need('stock', 'voir'), wrap(async (req, res) => {
  const p = [], where = [];
  if (isUuid(req.query.article)) { p.push(req.query.article); where.push(`m.article_id = $${p.length}`); }
  const rows = (await q(`SELECT m.id, m.date, m.type, m.quantite, m.cout_unitaire, m.motif, a.reference, a.designation,
      u.trigramme, dv.numero AS document_vente, da.numero AS document_achat,
      sum(m.quantite) OVER (PARTITION BY m.article_id ORDER BY m.date, m.id) AS stock_apres
    FROM mouvements_stock m JOIN articles a ON a.id = m.article_id LEFT JOIN utilisateurs u ON u.id = m.utilisateur_id
    LEFT JOIN documents_vente dv ON dv.id = m.document_vente_id LEFT JOIN documents_achat da ON da.id = m.document_achat_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY m.date DESC, m.id DESC LIMIT 500`, p)).rows;
  const voit = can(req.ctx, 'prix_achat', 'voir');
  res.json(rows.map((r) => ({ ...r, type_libelle: TYPES[r.type], cout_unitaire: voit ? r.cout_unitaire : undefined })));
}));

// Ajustement manuel (casse, perte, erreur de comptage) : quantité signée et motif obligatoires.
stockRouter.post('/stock/ajustement', need('stock', 'modifier'), wrap(async (req, res) => {
  const { article_id } = req.body || {};
  const quantite = Number(req.body?.quantite), motif = str(req.body?.motif, 300);
  if (!isUuid(article_id)) throw bad('Choisis un article.');
  if (!Number.isFinite(quantite) || quantite === 0) throw bad('Indique une quantité non nulle (négative pour une sortie).');
  if (!motif) throw bad('Indique le motif de l\'ajustement.');
  const a = (await q('SELECT a.reference, a.cmup, s.quantite AS stock FROM articles a JOIN v_stock s ON s.article_id = a.id WHERE a.id = $1', [article_id])).rows[0];
  if (!a) throw notFound('Article introuvable.');
  if (a.stock + quantite < 0) throw bad(`Stock insuffisant : ${a.stock} en stock.`);
  await tx((c) => c.query(`INSERT INTO mouvements_stock (article_id, type, quantite, cout_unitaire, motif, utilisateur_id) VALUES ($1,'ajustement',$2,$3,$4,$5)`,
    [article_id, quantite, a.cmup, motif, req.ctx.id]));
  await journaliser(req.ctx, { action: 'stock', entite: 'article', entiteId: article_id, libelle: `Ajustement de stock ${a.reference} : ${quantite > 0 ? '+' : ''}${quantite} (${motif})` });
  res.status(201).json({ stock: a.stock + quantite });
}));

// Valeur du stock au coût moyen (réservé aux rôles qui voient les prix d'achat)
stockRouter.get('/stock/valeur', need('prix_achat', 'voir'), wrap(async (_req, res) => {
  res.json((await q(`SELECT count(*) FILTER (WHERE s.quantite > 0)::int AS articles_en_stock, COALESCE(sum(s.quantite * a.cmup) FILTER (WHERE s.quantite > 0), 0)::numeric(14,2) AS valeur,
    count(*) FILTER (WHERE a.actif AND s.quantite <= a.stock_min)::int AS alertes FROM articles a JOIN v_stock s ON s.article_id = a.id`)).rows[0]);
}));
