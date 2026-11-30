<script setup>
defineProps({ titre: String, lot: Number, texte: String });
</script>
<template>
  <div class="page active">
    <div class="page-head"><div><h1>{{ titre }}</h1><div class="sub">{{ texte }}</div></div></div>
    <div class="card"><div class="empty-state">Ce module arrive avec le lot {{ lot }} du développement.</div></div>
  </div>
</template>
