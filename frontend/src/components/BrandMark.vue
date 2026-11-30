<script setup>
defineProps({ height: { type: Number, default: 30 } });
</script>
<template>
  <!-- engrenage stylisé, couleur or de la charte -->
  <svg :height="height" :width="height" viewBox="0 0 32 32" role="img" aria-label="Gestion pièces">
    <rect x="1" y="1" width="30" height="30" rx="7" fill="none" stroke="#C9A14A" stroke-width="2"/>
    <circle cx="16" cy="16" r="5" fill="none" stroke="#C9A14A" stroke-width="2"/>
    <path d="M16 6v3M16 23v3M6 16h3M23 16h3M8.9 8.9l2.1 2.1M21 21l2.1 2.1M8.9 23.1l2.1-2.1M21 11l2.1-2.1" stroke="#C9A14A" stroke-width="2" stroke-linecap="round"/>
  </svg>
</template>
