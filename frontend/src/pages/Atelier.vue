<script setup>
// Atelier mécanique : ordres de réparation des engins des clients et de notre parc.
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import Icone from '../components/Icone.vue';
import { api, qs } from '../api.js';
import { can, refresh } from '../store.js';
import { useData, useQueryParam } from '../composables.js';
import { fmt, fdate, STATUTS_OR, pillOR } from '../utils.js';

const router = useRouter();
const vue = useQueryParam('vue'), pour = useQueryParam('pour');
const rq = ref(''), q = ref(''); let t = null;
watch(rq, (v) => { clearTimeout(t); t = setTimeout(() => { q.value = v; }, 250); });
const { data: ordres, error } = useData(() => api.get('/ordres' + qs({ q: q.value, pour: pour.value, ...(vue.value === 'actifs' || !vue.value ? { actifs: 1 } : vue.value === 'tous' ? {} : { statut: vue.value }) })));
watch(() => [vue.value, pour.value, q.value], refresh);
const ONGLETS = [['', 'À l\'atelier'], ['termine', 'À facturer / à rendre'], ['facture', 'Facturés'], ['tous', 'Tous']];
</script>
<template>
  <div class="page active">
    <div class="page-head">
      <div><h1>Atelier mécanique</h1><div class="sub">Ordres de réparation : pièces prises sur le stock du magasin, main-d'œuvre, facture au client ou coût d'entretien du parc.</div></div>
      <div v-if="can('atelier', 'creer')">
        <router-link class="btn ghost" :to="{ path: '/atelier/nouveau', query: { pour: 'parc' } }"><Icone nom="parc" :taille="17" /> Engin du parc</router-link>
        <router-link class="btn amber" :to="{ path: '/atelier/nouveau', query: { pour: 'client' } }"><Icone nom="plus" :taille="17" /> Engin d'un client</router-link>
      </div>
    </div>
    <div class="bascules no-print" role="tablist"><button v-for="[k, l] in ONGLETS" :key="k" type="button" role="tab" class="bascule" :class="{ on: (vue || '') === k }" @click="vue = k || null">{{ l }}</button></div>
    <div class="card" style="padding:12px 16px;display:flex;gap:10px;flex-wrap:wrap">
      <input v-model="rq" placeholder="N° d'ordre, client, engin, immatriculation" style="flex:1;min-width:240px;padding:9px 12px">
      <select :value="pour || ''" aria-label="Engins" @change="pour = $event.target.value || null"><option value="">Clients et parc</option><option value="client">Engins des clients</option><option value="parc">Notre parc</option></select>
    </div>
    <div v-if="error" class="inline-error">{{ error }}</div>
    <div class="card"><div class="tablewrap"><table>
      <thead><tr><th>Ordre</th><th>Entrée</th><th>Engin</th><th>Client</th><th>Panne / motif</th><th>Statut</th><th class="num">Total HT</th></tr></thead>
      <tbody>
        <tr v-for="o in ordres || []" :key="o.id" class="row-click" @click="router.push('/atelier/' + o.id)">
          <td class="mono"><b>{{ o.numero }}</b></td><td>{{ fdate(o.date_entree) }}</td>
          <td><template v-if="o.pour === 'parc'"><span class="mono">{{ o.engin_code }}</span> {{ o.engin_designation }}</template><template v-else>{{ o.vehicule }}<div v-if="o.immatriculation" class="sub-note mono">{{ o.immatriculation }}</div></template></td>
          <td>{{ o.pour === 'parc' ? 'Notre parc' : o.client_nom }}</td>
          <td>{{ o.panne || '—' }}</td>
          <td><span class="pill" :class="pillOR[o.statut]">{{ STATUTS_OR[o.statut] }}</span><div v-if="o.facture_numero" class="sub-note mono">{{ o.facture_numero }}</div></td>
          <td class="num mono">{{ o.pour === 'client' ? fmt(o.total_ht) : '' }}</td>
        </tr>
        <tr v-if="ordres && !ordres.length"><td colspan="7" class="empty-state">Aucun ordre de réparation.</td></tr>
      </tbody>
    </table></div></div>
  </div>
</template>
