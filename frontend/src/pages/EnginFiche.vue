<script setup>
// Fiche d'un engin du parc : informations, tarifs, contrats, réparations et rentabilité.
import { ref, reactive, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api.js';
import { can, confirmDialog, notify } from '../store.js';
import { fmt, qte, fdate, STATUTS_ENGIN, STATUTS_CONTRAT, STATUTS_OR, MODES_TARIF, UNITE_TARIF, pillEngin, pillContrat, pillOR } from '../utils.js';

const route = useRoute(), router = useRouter();
const e = ref(null), erreur = ref(''), edition = ref(false), busy = ref(false);
const form = reactive({});
async function charger() {
  erreur.value = '';
  try { e.value = await api.get('/engins/' + route.params.id); Object.assign(form, e.value); } catch (x) { erreur.value = x.message; }
}
watch(() => route.params.id, charger, { immediate: true });
async function enregistrer() {
  busy.value = true; erreur.value = '';
  try { await api.put('/engins/' + e.value.id, form); edition.value = false; await charger(); } catch (x) { erreur.value = x.message; } finally { busy.value = false; }
}
async function retirer() {
  if (!(await confirmDialog(`Retirer ${e.value.code} du parc ? S'il a un historique, il est conservé et l'engin est seulement désactivé.`, 'Retirer du parc'))) return;
  try { const r = await api.del('/engins/' + e.value.id); notify(r.desactive ? 'Engin désactivé (historique conservé).' : 'Engin supprimé.'); router.push('/parc'); } catch (x) { erreur.value = x.message; }
}
const CHAMPS = [['code', 'Code'], ['designation', 'Désignation'], ['categorie', 'Catégorie'], ['marque', 'Marque'], ['modele', 'Modèle'], ['annee', 'Année'],
  ['numero_serie', 'N° de série'], ['immatriculation', 'Immatriculation']];
const TARIFS = [['tarif_jour', 'Tarif jour HT'], ['tarif_mois', 'Tarif mois HT'], ['tarif_heure', 'Tarif heure HT'], ['tarif_operateur_jour', 'Opérateur / jour HT'], ['caution_defaut', 'Caution par défaut']];
</script>
<template>
  <div class="page active">
    <div v-if="erreur && !e" class="inline-error">{{ erreur }}</div>
    <template v-if="e">
      <div class="page-head">
        <div><div class="sub"><router-link to="/parc" class="back-link">← Parc d'engins</router-link></div>
          <h1><span class="mono">{{ e.code }}</span> · {{ e.designation }} <span class="pill" :class="pillEngin[e.statut]">{{ STATUTS_ENGIN[e.statut] }}</span>
            <span v-if="!e.actif" class="pill muted">Retiré du parc</span></h1>
          <div v-if="e.statut === 'loue'" class="sub">Loué à <b>{{ e.loue_a }}</b> — <router-link :to="'/locations/' + e.contrat_id" class="mono">{{ e.contrat_numero }}</router-link>{{ e.date_retour_prevue ? ', retour prévu le ' + fdate(e.date_retour_prevue) : '' }}</div>
          <div v-if="e.statut === 'atelier'" class="sub">À l'atelier — <router-link :to="'/atelier/' + e.ordre_id" class="mono">{{ e.ordre_numero }}</router-link></div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <router-link v-if="e.statut === 'disponible' && can('location', 'creer')" class="btn amber" :to="{ path: '/locations/nouveau', query: { engin: e.id } }">Louer cet engin</router-link>
          <router-link v-if="e.statut !== 'loue' && e.statut !== 'atelier' && can('atelier', 'creer')" class="btn ghost" :to="{ path: '/atelier/nouveau', query: { engin: e.id } }">Envoyer à l'atelier</router-link>
          <button v-if="can('parc', 'modifier') && !edition" class="btn ghost" @click="edition = true">Modifier</button>
          <button v-if="can('parc', 'supprimer') && e.actif" class="btn danger" @click="retirer">Retirer du parc</button>
        </div>
      </div>
      <div v-if="erreur" class="inline-error">{{ erreur }}</div>

      <div class="kpi-row">
        <div class="kpi"><div class="label">Compteur</div><div class="value mono">{{ qte(e.compteur_heures) }} h</div></div>
        <div class="kpi"><div class="label">Jours loués</div><div class="value mono">{{ e.rentabilite.jours_loues }}</div><div class="sub-note">depuis l'entrée au parc</div></div>
        <div class="kpi"><div class="label">CA location HT</div><div class="value mono">{{ fmt(e.rentabilite.ca_ht) }}</div><div class="sub-note">factures validées − avoirs</div></div>
        <div v-if="e.rentabilite.marge != null" class="kpi"><div class="label">Après atelier</div><div class="value mono" :style="{ color: e.rentabilite.marge < 0 ? 'var(--red)' : '' }">{{ fmt(e.rentabilite.marge) }}</div><div class="sub-note">coût des réparations {{ fmt(e.rentabilite.cout_atelier) }}</div></div>
      </div>

      <div class="card" style="padding:8px 18px">
        <div class="grid2">
          <div v-for="[k, l] in CHAMPS" :key="k" class="field-row"><label>{{ l }}</label><input v-if="edition" v-model="form[k]" :type="k === 'annee' ? 'number' : 'text'"><span v-else :class="{ mono: ['code', 'numero_serie', 'immatriculation'].includes(k) }">{{ e[k] || '—' }}</span></div>
          <div class="field-row"><label>Compteur (h)</label><input v-if="edition" v-model="form.compteur_heures" type="number" min="0" step="0.1" style="width:120px"><span v-else class="mono">{{ qte(e.compteur_heures) }}</span></div>
          <div v-for="[k, l] in TARIFS" :key="k" class="field-row"><label>{{ l }}</label><input v-if="edition" v-model="form[k]" type="number" min="0" step="0.01" style="width:120px"><span v-else class="mono">{{ e[k] != null ? fmt(e[k]) : '—' }}</span></div>
          <div class="field-row"><label>Hors service</label><input type="checkbox" v-model="form.hors_service" :disabled="!edition"><span class="sub-note" style="margin-left:8px">Immobilisé : ne peut pas être loué.</span></div>
          <div class="field-row"><label>Actif</label><input type="checkbox" v-model="form.actif" :disabled="!edition"></div>
        </div>
        <div class="field-row" style="border-bottom:none"><label>Notes</label><input v-if="edition" v-model="form.notes"><span v-else>{{ e.notes || '—' }}</span></div>
        <div v-if="edition" style="display:flex;gap:6px;justify-content:flex-end;padding:8px 0">
          <button class="btn ghost" @click="edition = false; Object.assign(form, e)">Annuler</button><button class="btn amber" :disabled="busy" @click="enregistrer">Enregistrer</button>
        </div>
      </div>

      <div class="grid2" style="gap:16px;align-items:start">
        <div class="card"><div class="card-head" style="padding:12px 16px"><h3 style="margin:0;font-size:15px">Contrats de location</h3></div><div class="tablewrap"><table>
          <thead><tr><th>Contrat</th><th>Client</th><th>Période</th><th>Tarif</th><th>Statut</th></tr></thead>
          <tbody>
            <tr v-for="c in e.contrats" :key="c.id" class="row-click" @click="router.push('/locations/' + c.id)">
              <td class="mono"><b>{{ c.numero || '—' }}</b></td><td>{{ c.client_nom }}</td>
              <td>{{ fdate(c.date_sortie) }} → {{ c.date_retour ? fdate(c.date_retour) : (c.date_retour_prevue ? fdate(c.date_retour_prevue) + ' (prévu)' : '…') }}</td>
              <td class="mono" :title="MODES_TARIF[c.mode_tarif]">{{ fmt(c.prix_unitaire) }} {{ UNITE_TARIF[c.mode_tarif] }}</td>
              <td><span class="pill" :class="pillContrat[c.statut]">{{ STATUTS_CONTRAT[c.statut] }}</span></td>
            </tr>
            <tr v-if="!e.contrats.length"><td colspan="5" class="empty-state">Jamais loué.</td></tr>
          </tbody>
        </table></div></div>
        <div class="card"><div class="card-head" style="padding:12px 16px"><h3 style="margin:0;font-size:15px">Entretien et réparations</h3></div><div class="tablewrap"><table>
          <thead><tr><th>Ordre</th><th>Entrée</th><th>Motif</th><th>Statut</th><th v-if="can('prix_achat', 'voir')" class="num">Coût</th></tr></thead>
          <tbody>
            <tr v-for="o in e.ordres" :key="o.id" class="row-click" @click="router.push('/atelier/' + o.id)">
              <td class="mono"><b>{{ o.numero }}</b></td><td>{{ fdate(o.date_entree) }}</td><td>{{ o.panne || '—' }}</td>
              <td><span class="pill" :class="pillOR[o.statut]">{{ STATUTS_OR[o.statut] }}</span></td>
              <td v-if="can('prix_achat', 'voir')" class="num mono">{{ fmt(o.cout) }}</td>
            </tr>
            <tr v-if="!e.ordres.length"><td colspan="5" class="empty-state">Aucune réparation.</td></tr>
          </tbody>
        </table></div></div>
      </div>
    </template>
  </div>
</template>
