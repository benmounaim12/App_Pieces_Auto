<script setup>
import { computed } from 'vue';
import { api } from '../api.js';
import { state, can } from '../store.js';
import { useData } from '../composables.js';
import { fmt, qte, fdate, TYPES_VENTE } from '../utils.js';
import Icone from '../components/Icone.vue';

const { data: a } = useData(() => api.get('/accueil'));
const prenom = computed(() => (state.me?.user.nom || '').split(' ')[0]);

// Grandes tuiles d'action, selon les droits
const TUILES = [
  { icone: 'comptoir', couleur: '#EA580C', titre: 'Vente comptoir', sous: 'Douchette, encaissement, ticket', to: '/comptoir', droit: ['comptoir', 'creer'] },
  { icone: 'devis', couleur: '#2563EB', titre: 'Nouveau devis', sous: 'Pièces, main-d\'œuvre, remises', to: { path: '/ventes/nouveau', query: { type: 'devis' } }, droit: ['ventes', 'creer'] },
  { icone: 'facture', couleur: '#7C3AED', titre: 'Nouvelle facture', sous: 'Vente directe, BL automatique', to: { path: '/ventes/nouveau', query: { type: 'facture' } }, droit: ['ventes', 'creer'] },
  { icone: 'reglements', couleur: '#16A34A', titre: 'Encaisser', sous: 'Chèque, LCN, virement, espèces', to: '/reglements', droit: ['reglements', 'creer'] },
  { icone: 'reception', couleur: '#0D9488', titre: 'Réception', sous: 'Entrée en stock fournisseur', to: { path: '/achats/nouveau', query: { type: 'reception' } }, droit: ['achats', 'creer'] },
  { icone: 'inventaire', couleur: '#475569', titre: 'Inventaire', sous: 'Comptage et écarts', to: '/stock/inventaire', droit: ['stock', 'modifier'] },
  { icone: 'articles', couleur: '#DB2777', titre: 'Fiche pièce', sous: 'Références, prix, engins', to: '/articles', droit: ['articles', 'voir'] },
];
const tuiles = computed(() => TUILES.filter((t) => can(...t.droit)).slice(0, 6));

const iconeFamille = (l) => { const x = l.toLowerCase();
  return /filtr/.test(x) ? 'filtration' : /joint/.test(x) ? 'joints' : /huile|graisse/.test(x) ? 'huiles' : /liquide/.test(x) ? 'liquides'
    : /nettoy/.test(x) ? 'nettoyants' : /usure|godet/.test(x) ? 'usure' : 'moteur'; };
const heure = new Date().getHours();
const salut = heure < 18 ? 'Bonjour' : 'Bonsoir';
</script>

<template>
  <div class="page active accueil">
    <section class="hero">
      <div class="hero-top">
        <div>
          <div class="hero-kicker">{{ salut }} {{ prenom }}</div>
          <h1 class="hero-titre">{{ state.me.societe?.raison_sociale || 'JAYA Machines' }}</h1>
          <div class="hero-chips">
            <span class="hero-chip">{{ state.me.role.libelle }}</span>
            <span v-if="a && 'caisse' in a" class="hero-chip" :class="a.caisse ? 'ok' : 'off'">
              <span class="pastille"></span>{{ a.caisse ? 'Caisse ouverte par ' + a.caisse.par : 'Caisse fermée' }}</span>
          </div>
        </div>
        <router-link v-if="can('comptoir', 'voir')" to="/comptoir" class="hero-cta"><Icone nom="comptoir" :taille="22" /> Ouvrir le comptoir</router-link>
      </div>
      <div class="hero-kpis">
        <div v-if="a?.jour" class="hero-kpi"><div class="k-lbl"><span class="k-ic" style="background:#EA580C"><Icone nom="ticket" :taille="15" /></span>Ventes du jour</div>
          <div class="k-val">{{ fmt(a.jour.ventes_ttc).split(',')[0] }}<small>,{{ fmt(a.jour.ventes_ttc).split(',')[1] }} Dhs</small></div><div class="k-sub">TTC · {{ a.jour.tickets }} ticket(s), {{ a.jour.factures }} facture(s)</div></div>
        <div v-if="a?.encours" class="hero-kpi"><div class="k-lbl"><span class="k-ic" style="background:#16A34A"><Icone nom="reglements" :taille="15" /></span>À encaisser</div>
          <div class="k-val">{{ fmt(a.encours.total).split(',')[0] }}<small> Dhs</small></div><div class="k-sub">{{ a.encours.nb }} facture(s) · <b :class="{ rouge: a.encours.echues }">{{ a.encours.echues }} échue(s)</b></div></div>
        <div v-if="a?.stock" class="hero-kpi"><div class="k-lbl"><span class="k-ic" style="background:#2563EB"><Icone nom="stock" :taille="15" /></span>Pièces en stock</div>
          <div class="k-val">{{ qte(a.stock.pieces) }}</div><div class="k-sub">{{ a.stock.articles }} références au catalogue</div></div>
        <div v-if="a?.stock" class="hero-kpi"><div class="k-lbl"><span class="k-ic" style="background:#DC2626"><Icone nom="alerte" :taille="15" /></span>Stock à surveiller</div>
          <div class="k-val">{{ a.stock.alertes }}</div><div class="k-sub">dont {{ a.stock.ruptures }} en rupture</div></div>
      </div>
    </section>

    <div class="tuiles">
      <router-link v-for="t in tuiles" :key="t.titre" :to="t.to" class="tuile">
        <span class="tuile-ic" :style="{ background: t.couleur }"><Icone :nom="t.icone" :taille="26" /></span>
        <span class="tuile-txt"><b>{{ t.titre }}</b><small>{{ t.sous }}</small></span>
        <Icone nom="fleche" :taille="18" class="tuile-go" />
      </router-link>
    </div>

    <div class="accueil-grille">
      <section v-if="a?.familles?.length" class="bloc">
        <h2 class="bloc-titre"><span class="bloc-ic" style="background:#EA580C"><Icone nom="articles" :taille="16" /></span>Pièces par famille</h2>
        <div class="familles">
          <router-link v-for="f in a.familles" :key="f.id" :to="{ path: '/articles', query: { famille: f.id } }" class="famille">
            <Icone :nom="iconeFamille(f.libelle)" :taille="28" /><b>{{ f.libelle }}</b><small>{{ f.n }} réf.</small>
          </router-link>
        </div>
      </section>
      <section v-if="a?.constructeurs?.length" class="bloc">
        <h2 class="bloc-titre"><span class="bloc-ic" style="background:#0D9488"><Icone nom="engin" :taille="16" /></span>Par marque d'engin</h2>
        <div class="constructeurs">
          <router-link v-for="c in a.constructeurs" :key="c.marque" :to="{ path: '/articles', query: { q: c.marque } }" class="constructeur">
            <b>{{ c.marque.toUpperCase() }}</b><small>{{ c.n }} réf. d'origine</small>
          </router-link>
        </div>
      </section>
    </div>

    <div class="accueil-grille">
      <section v-if="a?.derniers" class="bloc">
        <h2 class="bloc-titre"><span class="bloc-ic" style="background:#7C3AED"><Icone nom="ventes" :taille="16" /></span>Dernières ventes
          <router-link to="/ventes" class="bloc-lien">Toutes</router-link></h2>
        <router-link v-for="d in a.derniers" :key="d.id" :to="'/ventes/' + d.id" class="ligne-doc">
          <span class="mono"><b>{{ d.numero || 'Brouillon' }}</b></span><span class="sub-note">{{ TYPES_VENTE[d.type] }} · {{ fdate(d.date) }}</span>
          <span class="ligne-client">{{ d.client }}</span><b class="mono">{{ fmt(d.total_ttc) }}</b>
        </router-link>
        <p v-if="!a.derniers.length" class="sub-note">Aucune vente pour l'instant.</p>
      </section>
      <section v-if="a?.alertes" class="bloc">
        <h2 class="bloc-titre"><span class="bloc-ic" style="background:#DC2626"><Icone nom="alerte" :taille="16" /></span>Stock à surveiller
          <router-link :to="{ path: '/articles', query: { alerte: '1' } }" class="bloc-lien">Tout voir</router-link></h2>
        <router-link v-for="x in a.alertes" :key="x.id" :to="{ path: '/articles', query: { q: x.reference } }" class="ligne-doc">
          <span class="mono"><b>{{ x.reference }}</b></span><span class="ligne-client">{{ x.designation }}</span>
          <span class="pill" :class="x.stock <= 0 ? 'overdue' : 'pending'">{{ x.stock <= 0 ? 'rupture' : qte(x.stock) + ' / min ' + qte(x.stock_min) }}</span>
        </router-link>
        <p v-if="!a.alertes.length" class="sub-note">Tous les stocks sont au-dessus du minimum.</p>
      </section>
    </div>
  </div>
</template>
