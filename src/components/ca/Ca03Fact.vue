<script setup lang="ts">
import { computed, ref } from 'vue'
import { CA03_HELP, type Ca03HelpTopic } from '../../constants/ca03Help'

const props = defineProps<{ topic: Ca03HelpTopic }>()

const entry = computed(() => CA03_HELP[props.topic])
const open = ref(false)
</script>

<template>
  <div class="ca03-fact">
    <div class="ca03-fact-head">
      <span class="ca03-fact-label" :title="entry.tip">{{ entry.label }}</span>
      <button
        type="button"
        class="ca03-help-btn"
        :aria-expanded="open"
        :aria-label="`About ${entry.label}`"
        :title="entry.tip"
        @click="open = !open"
      >?</button>
    </div>
    <div class="ca03-fact-value"><slot /></div>
    <p v-if="open" class="ca03-help-text">{{ entry.help }}</p>
  </div>
</template>
