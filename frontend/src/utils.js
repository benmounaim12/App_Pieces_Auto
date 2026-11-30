export const fmt = (n) => (Number(n) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const qte = (n) => (Number(n) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
export const fdatetime = (ts) => { if (!ts) return '—'; const d = new Date(ts); const p = (n) => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
export const fdate = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');

export const MODULES = [
  ['tableau_de_bord', 'Tableau de bord'], ['articles', 'Articles (catalogue)'], ['stock', 'Stock'], ['clients', 'Clients'], ['fournisseurs', 'Fournisseurs'],
  ['ventes', 'Ventes (devis, commandes, BL, factures, avoirs)'], ['comptoir', 'Comptoir (tickets)'], ['achats', 'Achats'], ['reglements', 'Règlements'],
  ['rapports', 'Rapports'], ['prix_achat', 'Prix d\'achat et marges'], ['derogations', 'Dérogations (stock, prix, plafond)'],
  ['journal', "Journal d'activité"], ['parametres', 'Paramètres société'], ['utilisateurs', 'Utilisateurs'], ['roles', 'Rôles et droits'],
];
export const ACTIONS = [['voir', 'Voir'], ['creer', 'Créer'], ['modifier', 'Modifier'], ['valider', 'Valider'], ['supprimer', 'Supprimer'], ['exporter', 'Exporter']];
// Actions qui ont un sens pour chaque module (catalogue renvoyé par le serveur)
let catalogue = {};
export const setCatalogue = (c) => { catalogue = c || {}; };
export const actionPossible = (module, action) => (catalogue[module] || []).includes(action);

export const CATEGORIES_VEHICULE = { auto: 'Automobile', utilitaire: 'Utilitaire', camion: 'Camion', engin_tp: 'Engin TP', agricole: 'Agricole', manutention: 'Manutention', autre: 'Autre' };
export const TYPES_REF = { oem: 'Constructeur (OEM)', equivalent: 'Équivalence', fournisseur: 'Réf. fournisseur' };

export function downloadCSV(name, rows) {
  const csv = rows.map((r) => r.map((c) => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
}

// Lecture d'un CSV exporté d'Excel (séparateur ; ou ,) — guillemets gérés.
export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const sep = (text.split('\n')[0].match(/;/g) || []).length >= (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') inQ = false; else cell += ch; }
    else if (ch === '"') inQ = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
