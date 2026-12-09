// PDF des documents de vente et d'achat (pdfmake, polices Roboto embarquées : aucun navigateur côté serveur).
import { createRequire } from 'node:module';
import { q } from './db.js';
import { LIBELLE_TYPE, montantEnLettres } from './documents.js';

const require = createRequire(import.meta.url);
const PdfPrinter = require('pdfmake');
const vfs = require('pdfmake/build/vfs_fonts');
const f = (n) => Buffer.from((vfs.pdfMake ? vfs.pdfMake.vfs : vfs)[n], 'base64');
const printer = new PdfPrinter({ Roboto: { normal: f('Roboto-Regular.ttf'), bold: f('Roboto-Medium.ttf'), italics: f('Roboto-Italic.ttf'), bolditalics: f('Roboto-MediumItalic.ttf') } });

const GRAPHITE = '#12171E', ORANGE = '#C2410C', SIGNAL = '#F26B1D', ACIER = '#566070', TRAIT = '#DCE1E8';
const n2 = (n) => Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ | /g, ' ');
const nq = (n) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 }).replace(/ | /g, ' ');
const jj = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');

function enPdf(def) {
  return new Promise((resolve, reject) => {
    const doc = printer.createPdfKitDocument(def);
    const parts = [];
    doc.on('data', (c) => parts.push(c)); doc.on('end', () => resolve(Buffer.concat(parts))); doc.on('error', reject);
    doc.end();
  });
}

// Écrou hexagonal de la charte
const logo = { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M32 4l24 14v28L32 60 8 46V18z" fill="#C2410C"/><circle cx="32" cy="32" r="11" fill="#FFFFFF"/></svg>', width: 36 };

function entete(soc, titre, numero, infos) {
  return [
    { columns: [
      { width: 46, ...logo },
      { width: '*', stack: [
        { text: soc.raison_sociale.toUpperCase(), bold: true, fontSize: 14 },
        { text: [soc.adresse, soc.ville].filter(Boolean).join(' · '), color: ACIER },
        { text: [soc.telephone && 'Tél. ' + soc.telephone, soc.email].filter(Boolean).join(' · '), color: ACIER },
      ] },
      { width: 'auto', alignment: 'right', stack: [
        { text: titre.toUpperCase(), bold: true, fontSize: 18 },
        { text: numero, bold: true, color: ORANGE, fontSize: 12 },
        ...infos.map((t) => ({ text: t, color: ACIER })),
      ] },
    ] },
    { canvas: [{ type: 'rect', x: 0, y: 8, w: 515, h: 3, color: SIGNAL }], margin: [0, 0, 0, 12] },
  ];
}

const pied = (soc) => (page, pages) => ({
  margin: [40, 0, 40, 0],
  stack: [
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: TRAIT }] },
    { text: [soc.raison_sociale, soc.rc && 'RC ' + soc.rc, soc.identifiant_fiscal && 'IF ' + soc.identifiant_fiscal, soc.patente && 'Patente ' + soc.patente,
      soc.cnss && 'CNSS ' + soc.cnss, soc.ice && 'ICE ' + soc.ice].filter(Boolean).join(' · '), alignment: 'center', fontSize: 7.5, color: ACIER, margin: [0, 4, 0, 0] },
    { text: `Page ${page} / ${pages}`, alignment: 'center', fontSize: 7.5, color: ACIER },
  ],
});

const cellH = (t, align = 'left') => ({ text: t, bold: true, color: '#FFFFFF', fillColor: GRAPHITE, fontSize: 8, alignment: align, margin: [0, 2, 0, 2] });

export async function pdfVente(d, { prix = false } = {}) {
  const soc = (await q('SELECT * FROM parametres_societe WHERE id = 1')).rows[0];
  const client = (await q('SELECT * FROM clients WHERE id = $1', [d.client_id])).rows[0];
  const montrerPrix = d.type === 'bl' ? prix : true;     // le BL sort sans prix, sauf demande
  const titre = LIBELLE_TYPE[d.type];
  const infos = [`Date : ${jj(d.date)}`];
  if (d.echeance) infos.push(`${d.type === 'devis' ? 'Valable jusqu\'au' : 'Échéance'} : ${jj(d.echeance)}`);

  const refs = [];
  if (d.sources?.length) refs.push(`${d.type === 'facture' ? 'Livraisons' : 'Origine'} : ${d.sources.map((s) => s.numero).join(', ')}`);
  if (d.type === 'avoir' && d.origine_numero) refs.push(`Facture d'origine : ${d.origine_numero}`);
  if (d.reference_client) refs.push(`Votre référence : ${d.reference_client}`);
  if (d.motif) refs.push(`Motif : ${d.motif}`);

  const body = [[cellH('Référence'), cellH('Désignation'), cellH('Qté', 'right'),
    ...(montrerPrix ? [cellH('P.U. HT', 'right'), cellH('Rem.', 'right'), cellH('Total HT', 'right')] : [])]];
  for (const l of d.lignes) body.push([
    { text: l.reference || '', fontSize: 8.5 }, { text: l.designation, fontSize: 8.5 }, { text: nq(l.quantite), alignment: 'right', fontSize: 8.5 },
    ...(montrerPrix ? [{ text: n2(l.prix_unitaire_ht), alignment: 'right', fontSize: 8.5 }, { text: Number(l.remise_pct) ? nq(l.remise_pct) + ' %' : '', alignment: 'right', fontSize: 8.5 },
      { text: n2(l.total_ht), alignment: 'right', fontSize: 8.5 }] : []),
  ]);

  const content = [
    ...entete(soc, titre, d.numero || 'BROUILLON', infos),
    { columns: [
      { width: '*', stack: refs.map((t) => ({ text: t, margin: [0, 0, 0, 2] })) },
      { width: 250, table: { widths: ['*'], body: [[{ stack: [
        { text: d.type === 'bl' ? 'LIVRÉ À' : 'CLIENT', fontSize: 7.5, color: ACIER, bold: true },
        { text: client.nom, bold: true, fontSize: 11 },
        client.adresse ? { text: client.adresse } : '',
        { text: [client.ville, client.ice && 'ICE ' + client.ice].filter(Boolean).join(' · ') },
        { text: `Client ${client.code}`, color: ACIER },
      ], margin: [6, 4, 6, 4] }]] }, layout: { hLineColor: () => TRAIT, vLineColor: () => TRAIT } },
    ], margin: [0, 0, 0, 14] },
    { table: { headerRows: 1, widths: montrerPrix ? [70, '*', 32, 58, 34, 64] : [80, '*', 50], body },
      layout: { hLineWidth: (i) => (i <= 1 ? 0 : 0.5), vLineWidth: () => 0, hLineColor: () => TRAIT, paddingTop: () => 4, paddingBottom: () => 4 } },
  ];

  if (montrerPrix) {
    const lignesTot = [['Total HT', n2(d.total_ht)]];
    if (Number(d.remise_globale_pct)) lignesTot.unshift([`Remise globale ${nq(d.remise_globale_pct)} %`, 'incluse']);
    for (const t of d.tva) lignesTot.push([`TVA ${nq(t.taux)} %`, n2(t.tva)]);
    content.push({ columns: [
      { width: '*', table: { body: [[{ text: 'Taux', color: ACIER, fontSize: 8 }, { text: 'Base HT', color: ACIER, fontSize: 8, alignment: 'right' }, { text: 'TVA', color: ACIER, fontSize: 8, alignment: 'right' }],
        ...d.tva.map((t) => [nq(t.taux) + ' %', { text: n2(t.base), alignment: 'right' }, { text: n2(t.tva), alignment: 'right' }])] }, layout: 'noBorders', margin: [0, 12, 0, 0] },
      { width: 210, margin: [0, 12, 0, 0], stack: [
        { table: { widths: ['*', 'auto'], body: lignesTot.map(([a, b]) => [a, { text: b, alignment: 'right' }]) }, layout: 'noBorders' },
        { table: { widths: ['*', 'auto'], body: [[{ text: `Total TTC`, bold: true, color: '#FFFFFF', fillColor: GRAPHITE, margin: [4, 4, 0, 4] },
          { text: `${n2(d.total_ttc)} Dhs`, bold: true, color: '#FF8A3D', fillColor: GRAPHITE, alignment: 'right', margin: [0, 4, 4, 4] }]] }, layout: 'noBorders', margin: [0, 4, 0, 0] },
      ] },
    ] });
    if (['facture', 'avoir', 'devis'].includes(d.type)) {
      const verbe = d.type === 'facture' ? 'Arrêtée la présente facture' : d.type === 'avoir' ? 'Arrêté le présent avoir' : 'Arrêté le présent devis';
      content.push({ table: { widths: ['*'], body: [[{ text: [`${verbe} à la somme de : `, { text: `${montantEnLettres(d.total_ttc)} TTC.`, bold: true }], fillColor: '#F2F4F7', margin: [6, 6, 6, 6] }]] },
        layout: 'noBorders', margin: [0, 14, 0, 0] });
    }
  }
  const bas = [];
  if (d.type === 'facture' && (soc.banque || soc.rib)) bas.push(`Règlement par virement : ${[soc.banque, soc.rib && 'RIB ' + soc.rib].filter(Boolean).join(' · ')}`);
  if (d.notes) bas.push(d.notes);
  if (soc.pied_document) bas.push(soc.pied_document);
  content.push({ columns: [
    { width: '*', stack: bas.map((t) => ({ text: t, color: ACIER, margin: [0, 0, 0, 3] })) },
    { width: 170, table: { widths: ['*'], heights: [60], body: [[{ text: d.type === 'bl' ? 'Reçu par (nom, date, signature)' : 'Cachet et signature', color: ACIER, fontSize: 8, alignment: 'center' }]] },
      layout: { hLineColor: () => TRAIT, vLineColor: () => TRAIT } },
  ], margin: [0, 18, 0, 0] });

  return enPdf({
    pageSize: 'A4', pageMargins: [40, 40, 40, 60], defaultStyle: { font: 'Roboto', fontSize: 9, color: '#161B22' },
    info: { title: `${titre} ${d.numero || 'brouillon'}` },
    watermark: d.statut === 'brouillon' ? { text: 'BROUILLON', color: '#C2410C', opacity: 0.08, bold: true } : d.statut === 'annule' ? { text: 'ANNULÉ', color: '#B42318', opacity: 0.1, bold: true } : undefined,
    content, footer: pied(soc),
  });
}

// Bon de commande adressé à un fournisseur (prix d'achat HT, TVA, total TTC)
export async function pdfCommandeFournisseur(d) {
  const soc = (await q('SELECT * FROM parametres_societe WHERE id = 1')).rows[0];
  const fo = (await q('SELECT * FROM fournisseurs WHERE id = $1', [d.fournisseur_id])).rows[0];
  const infos = [`Date : ${jj(d.date)}`];
  if (d.echeance) infos.push(`Livraison souhaitée : ${jj(d.echeance)}`);

  const body = [[cellH('Référence'), cellH('Désignation'), cellH('Qté', 'right'), cellH('P.U. HT', 'right'), cellH('Rem.', 'right'), cellH('Total HT', 'right')]];
  for (const l of d.lignes) body.push([
    { text: l.reference || '', fontSize: 8.5 }, { text: l.designation, fontSize: 8.5 }, { text: nq(l.quantite), alignment: 'right', fontSize: 8.5 },
    { text: n2(l.prix_unitaire_ht), alignment: 'right', fontSize: 8.5 }, { text: Number(l.remise_pct) ? nq(l.remise_pct) + ' %' : '', alignment: 'right', fontSize: 8.5 },
    { text: n2(l.total_ht), alignment: 'right', fontSize: 8.5 },
  ]);
  const lignesTot = [['Total HT', n2(d.total_ht)], ...d.tva.map((t) => [`TVA ${nq(t.taux)} %`, n2(t.tva)])];
  const bas = ['Merci de rappeler le numéro de ce bon de commande sur votre bon de livraison et votre facture.'];
  if (d.notes) bas.push(d.notes);

  const content = [
    ...entete(soc, 'Bon de commande', d.numero || 'BROUILLON', infos),
    { columns: [
      { width: '*', stack: [
        { text: 'LIVRAISON', fontSize: 7.5, color: ACIER, bold: true },
        { text: soc.raison_sociale, bold: true },
        { text: [soc.adresse, soc.ville].filter(Boolean).join(' · ') || '—' },
        soc.telephone ? { text: 'Tél. ' + soc.telephone } : '',
      ] },
      { width: 250, table: { widths: ['*'], body: [[{ stack: [
        { text: 'FOURNISSEUR', fontSize: 7.5, color: ACIER, bold: true },
        { text: fo.nom, bold: true, fontSize: 11 },
        fo.adresse ? { text: fo.adresse } : '',
        { text: [fo.ville, fo.pays && fo.pays !== 'Maroc' ? fo.pays : null, fo.ice && 'ICE ' + fo.ice].filter(Boolean).join(' · ') },
        { text: [fo.telephone && 'Tél. ' + fo.telephone, fo.email].filter(Boolean).join(' · ') },
        { text: `Fournisseur ${fo.code}`, color: ACIER },
      ], margin: [6, 4, 6, 4] }]] }, layout: { hLineColor: () => TRAIT, vLineColor: () => TRAIT } },
    ], margin: [0, 0, 0, 14] },
    { table: { headerRows: 1, widths: [70, '*', 32, 58, 34, 64], body },
      layout: { hLineWidth: (i) => (i <= 1 ? 0 : 0.5), vLineWidth: () => 0, hLineColor: () => TRAIT, paddingTop: () => 4, paddingBottom: () => 4 } },
    { columns: [
      { width: '*', text: '' },
      { width: 210, margin: [0, 12, 0, 0], stack: [
        { table: { widths: ['*', 'auto'], body: lignesTot.map(([a, b]) => [a, { text: b, alignment: 'right' }]) }, layout: 'noBorders' },
        { table: { widths: ['*', 'auto'], body: [[{ text: 'Total TTC', bold: true, color: '#FFFFFF', fillColor: GRAPHITE, margin: [4, 4, 0, 4] },
          { text: `${n2(d.total_ttc)} Dhs`, bold: true, color: '#FF8A3D', fillColor: GRAPHITE, alignment: 'right', margin: [0, 4, 4, 4] }]] }, layout: 'noBorders', margin: [0, 4, 0, 0] },
      ] },
    ] },
    { table: { widths: ['*'], body: [[{ text: ['Arrêté le présent bon de commande à la somme de : ', { text: `${montantEnLettres(d.total_ttc)} TTC.`, bold: true }], fillColor: '#F2F4F7', margin: [6, 6, 6, 6] }]] },
      layout: 'noBorders', margin: [0, 14, 0, 0] },
    { columns: [
      { width: '*', stack: bas.map((t) => ({ text: t, color: ACIER, margin: [0, 0, 0, 3] })) },
      { width: 170, table: { widths: ['*'], heights: [60], body: [[{ text: 'Cachet et signature', color: ACIER, fontSize: 8, alignment: 'center' }]] },
        layout: { hLineColor: () => TRAIT, vLineColor: () => TRAIT } },
    ], margin: [0, 18, 0, 0] },
  ];
  return enPdf({
    pageSize: 'A4', pageMargins: [40, 40, 40, 60], defaultStyle: { font: 'Roboto', fontSize: 9, color: '#161B22' },
    info: { title: `Bon de commande ${d.numero || 'brouillon'}` },
    watermark: d.statut === 'brouillon' ? { text: 'BROUILLON', color: '#C2410C', opacity: 0.08, bold: true } : d.statut === 'annule' ? { text: 'ANNULÉ', color: '#B42318', opacity: 0.1, bold: true } : undefined,
    content, footer: pied(soc),
  });
}
