<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { api } from './api.js';
import { state } from './store.js';
import { ROUTES, premierePage } from './router.js';
import Login from './components/Login.vue';
import DialogHost from './components/DialogHost.vue';
import IdleGuard from './components/IdleGuard.vue';
import PasswordModal from './components/PasswordModal.vue';
import BrandMark from './components/BrandMark.vue';

const router = useRouter(), route = useRoute();
const userMenu = ref(false), pwModal = ref(false);

onMounted(async () => {
  try { state.me = await api.get('/auth/me'); } catch { state.me = null; }
  state.ready = true;
});
watch(() => state.me, (me) => {
  if (!me) return;
  const r = ROUTES.find((x) => x.name === route.name);
  if (route.name === 'accueil' || (r && !r.allowed())) router.replace({ name: premierePage() });
});

const icons = {
  comptoir: '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="M3 10h18"/><circle cx="12" cy="14" r="2"/>',
  ventes: '<path d="M6 2h9l5 5v15H6z"/><path d="M15 2v5h5M9 13h6M9 17h6"/>',
  reglements: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  articles: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  stock: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  clients: '<circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c0-3.6 3-6 6.5-6s6.5 2.4 6.5 6"/>',
  fournisseurs: '<path d="M3 7h13v10H3zM16 10h3l2 3v4h-5"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/>',
  achats: '<path d="M3 4h2l2.4 11.2a2 2 0 002 1.6h7.7a2 2 0 002-1.5L21 8H6"/><circle cx="10" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>',
  dashboard: '<rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/>',
  parametres: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
  utilisateurs: '<circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c0-3.6 3-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="18" cy="8" r="2.4"/><path d="M16 14.3c2.9.5 5 2.6 5 5.7"/>',
  journal: '<path d="M6 3h10l3 3v15H6z"/><path d="M9 10h7M9 14h7M9 18h4"/>',
};
const LABELS = { comptoir: 'Comptoir', ventes: 'Ventes', reglements: 'Règlements', articles: 'Articles', stock: 'Stock', clients: 'Clients', fournisseurs: 'Fournisseurs',
  achats: 'Achats', dashboard: 'Tableau de bord', parametres: 'Paramètres', utilisateurs: 'Utilisateurs et rôles', journal: "Journal d'activité" };
const GROUPS = [['Vente', ['comptoir', 'ventes', 'reglements', 'clients']], ['Catalogue et stock', ['articles', 'stock', 'achats', 'fournisseurs']],
  ['Pilotage', ['dashboard']], ['Administration', ['parametres', 'utilisateurs', 'journal']]];
const ACTIF = { document_vente: 'ventes', document_achat: 'achats', inventaire: 'stock', releve: 'reglements' };
const nav = computed(() => GROUPS.map(([g, names]) => ({ g, items: names.map((n) => ROUTES.find((r) => r.name === n)).filter((r) => r && r.allowed()) })).filter((x) => x.items.length));

const initials = computed(() => (state.me ? state.me.user.nom.split(/[\s—-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') : ''));
const dateLabel = (() => { const s = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1); })();

async function logout() {
  try { await api.post('/auth/logout'); } catch { /* on déconnecte quand même */ }
  state.me = null; userMenu.value = false; router.replace('/');
}
function closeMenus(e) { if (!e.target.closest('.user-select-wrap')) userMenu.value = false; }
</script>

<template>
  <div v-if="!state.ready" class="loading">Chargement…</div>
  <Login v-else-if="!state.me" />
  <router-view v-else-if="route.meta.nu" />
  <div v-else style="display:flex;min-height:100vh;width:100%" @click="closeMenus">
    <IdleGuard />
    <div class="sidebar">
      <div class="brand">
        <BrandMark class="brand-mark" :height="30" />
        <div class="brand-text">{{ state.me.societe?.raison_sociale || 'Gestion pièces' }}<br><small>Gestion commerciale</small></div>
      </div>
      <nav>
        <template v-for="g in nav" :key="g.g">
          <div class="nav-group">{{ g.g }}</div>
          <router-link v-for="r in g.items" :key="r.name" :to="r.path" class="nav-item" :class="{ active: route.name === r.name || ACTIF[route.name] === r.name }" style="text-decoration:none">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" v-html="icons[r.name]"></svg>{{ LABELS[r.name] }}
          </router-link>
        </template>
      </nav>
    </div>
    <div class="main">
      <div class="topbar">
        <div class="topbar-date">{{ dateLabel }}</div>
        <div class="topbar-right">
          <div class="user-select-wrap" style="position:relative">
            <div class="current-user" @click.stop="userMenu = !userMenu">
              <div class="avatar">{{ initials }}</div>
              <div class="current-user-info">
                <div class="current-user-name">{{ state.me.user.nom }}</div>
                <div class="current-user-role">{{ state.me.role.libelle }}</div>
              </div>
            </div>
            <div class="societe-menu" :class="{ open: userMenu }" style="right:0;left:auto;min-width:240px">
              <div class="user-menu-item" @click="pwModal = true; userMenu = false">Changer mon mot de passe</div>
              <div class="user-menu-item" @click="logout">Se déconnecter</div>
            </div>
          </div>
        </div>
      </div>
      <div class="content"><router-view /></div>
    </div>
  </div>
  <PasswordModal v-if="pwModal" @close="pwModal = false" />
  <DialogHost />
</template>
