<script setup>
import { ref } from 'vue';
import { api } from '../api.js';
import { state } from '../store.js';
import { brand } from '../brand.js';
import BrandMark from './BrandMark.vue';
const email = ref(''), pw = ref(''), error = ref(''), busy = ref(false);
async function submit() {
  error.value = ''; busy.value = true;
  try { const me = await api.post('/auth/login', { email: email.value, mot_de_passe: pw.value }); state.sessionMsg = ''; state.me = me; }
  catch (e) { error.value = e.message; } finally { busy.value = false; }
}
</script>
<template>
  <div class="login-wrap">
    <form class="login-card" @submit.prevent="submit">
      <div class="login-logo"><BrandMark :height="64" clair /></div>
      <h1>{{ brand.nom }}</h1>
      <div class="sub">{{ brand.accroche }}</div>
      <label for="em">Email</label><input id="em" v-model="email" type="email" autocomplete="username" required autofocus>
      <label for="pw">Mot de passe</label><input id="pw" v-model="pw" type="password" autocomplete="current-password" required>
      <div v-if="state.sessionMsg && !error" class="info-box warn" style="margin:8px 0">{{ state.sessionMsg }}</div>
      <div class="login-error">{{ error }}</div>
      <button class="btn amber" :disabled="busy">{{ busy ? 'Connexion…' : 'Se connecter' }}</button>
    </form>
  </div>
</template>
