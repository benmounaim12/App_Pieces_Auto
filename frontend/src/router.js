import { createRouter, createWebHistory } from 'vue-router';
import { can, canAny, state } from './store.js';
import Articles from './pages/Articles.vue';
import Clients from './pages/Clients.vue';
import Fournisseurs from './pages/Fournisseurs.vue';
import Stock from './pages/Stock.vue';
import Parametres from './pages/Parametres.vue';
import Utilisateurs from './pages/Utilisateurs.vue';
import Journal from './pages/Journal.vue';
import AVenir from './pages/AVenir.vue';

export const ROUTES = [
  { path: '/', alias: '/articles', name: 'articles', component: Articles, allowed: () => can('articles', 'voir') },
  { path: '/stock', name: 'stock', component: Stock, allowed: () => can('stock', 'voir') },
  { path: '/clients', name: 'clients', component: Clients, allowed: () => can('clients', 'voir') },
  { path: '/fournisseurs', name: 'fournisseurs', component: Fournisseurs, allowed: () => can('fournisseurs', 'voir') },
  { path: '/ventes', name: 'ventes', component: AVenir, props: { titre: 'Ventes', lot: 2, texte: 'Devis, bons de commande, bons de livraison, factures et avoirs.' }, allowed: () => can('ventes', 'voir') },
  { path: '/comptoir', name: 'comptoir', component: AVenir, props: { titre: 'Comptoir', lot: 3, texte: 'Vente rapide, ticket de caisse 80 mm et clôture journalière.' }, allowed: () => can('comptoir', 'voir') },
  { path: '/reglements', name: 'reglements', component: AVenir, props: { titre: 'Règlements', lot: 3, texte: 'Encaissements, chèques et LCN en portefeuille, relevés clients.' }, allowed: () => can('reglements', 'voir') },
  { path: '/achats', name: 'achats', component: AVenir, props: { titre: 'Achats', lot: 4, texte: 'Commandes fournisseurs, réceptions, factures et frais d\'approche.' }, allowed: () => can('achats', 'voir') },
  { path: '/tableau-de-bord', name: 'dashboard', component: AVenir, props: { titre: 'Tableau de bord', lot: 4, texte: 'Chiffre d\'affaires, marges, meilleures ventes, stock dormant.' }, allowed: () => can('tableau_de_bord', 'voir') },
  { path: '/parametres', name: 'parametres', component: Parametres, allowed: () => can('parametres', 'voir') },
  { path: '/utilisateurs', name: 'utilisateurs', component: Utilisateurs, allowed: () => canAny([['utilisateurs', 'voir'], ['roles', 'voir']]) },
  { path: '/journal', name: 'journal', component: Journal, allowed: () => can('journal', 'voir') },
];

const router = createRouter({ history: createWebHistory(), routes: ROUTES });
export const premierePage = () => (ROUTES.find((x) => x.allowed()) || ROUTES[0]).name;
router.beforeEach((to) => {
  const r = ROUTES.find((x) => x.name === to.name);
  if (state.me && r && !r.allowed()) { const n = premierePage(); return n === to.name ? true : { name: n }; }
  return true;
});
export default router;
