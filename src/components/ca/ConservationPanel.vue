<script setup lang="ts">
import { ref } from 'vue'
import { stateChar } from '../../utils/caMath'
import type { ConservationView } from '../../composables/useRuleConservation'

defineProps<{
  stateCount: number
  colors: string[]
  particle: number
  supported: boolean
  unsupportedText: string
  view: ConservationView | null
  canUndo: boolean
  lastChange: string
  /** True when some templates of the current rule draw their output at random. */
  hasRandomTemplates: boolean
}>()

const emit = defineEmits<{
  'set-particle': [value: number]
  'make-conserving': []
  undo: []
}>()

// Collapsed by default, like the analysis panels below it.
const collapsed = ref(true)

/** Up to this many states the particle is picked with buttons, above it with a number input. */
const BUTTON_STATES = 8

function onParticleInput(event: Event): void {
  const value = parseInt((event.target as HTMLInputElement).value, 10)
  if (!isNaN(value)) {
    emit('set-particle', value)
  }
}
</script>

<template>
  <div class="ca-analysis">
    <h3 class="ca-panel-title">
      <button type="button" class="ca-panel-title--toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        <span class="ca-panel-toggle-icon" aria-hidden="true">{{ collapsed ? '▶' : '▼' }}</span> Particle conservation
      </button>
    </h3>
    <div v-if="!collapsed" class="ca-control ca-control--wide">
      <label class="ca-label">
        Checks the rule table itself, no run needed: a state is conserved when the number of cells in that
        state is the same in every generation, for every initial row - its cells can only move, never appear
        or vanish (like rule 184, the traffic rule).
      </label>

      <div class="ca-inline">
        <span class="ca-field-cap">state k</span>
        <span v-if="stateCount <= BUTTON_STATES" class="ca-seg">
          <button
            v-for="s in stateCount"
            :key="s"
            type="button"
            :class="{ on: particle === s - 1 }"
            :disabled="!supported"
            @click="emit('set-particle', s - 1)"
          >
            <span class="ca-dot" :style="{ background: colors[s - 1] }"></span>{{ stateChar(s - 1) }}
          </button>
        </span>
        <input
          v-else
          class="ca-number ca-number--sm"
          type="number"
          min="0"
          :max="stateCount - 1"
          step="1"
          aria-label="state k"
          :value="particle"
          :disabled="!supported"
          @change="onParticleInput"
        />
      </div>

      <template v-if="supported && view">
        <div class="ca-inline">
          <span class="ca-count-chip" :class="view.conserves ? 'ca-sub-ok' : 'ca-sub-miss'">
            {{ view.conserves ? 'conserved' : 'not conserved' }}
          </span>
          <span class="ca-meter">{{ view.detail }}</span>
        </div>
        <div v-if="view.conflict" class="ca-inline ca-conservation-conflict">
          <span class="ca-field-cap">for example</span>
          <span class="ca-cell" v-for="(cell, i) in view.conflict.cells" :key="i">
            <span
              class="ca-sq"
              :class="{ 'ca-conservation-centre': i === view.conflict.centre }"
              :style="{ background: colors[cell] }"
            ></span>
            <span class="ca-cap">{{ stateChar(cell) }}</span>
          </span>
          <span class="ca-conservation-arrow">→</span>
          <span class="ca-cell">
            <span class="ca-sq" :style="{ background: colors[view.conflict.output] }"></span>
            <span class="ca-cap">{{ stateChar(view.conflict.output) }}</span>
          </span>
        </div>
        <div v-if="hasRandomTemplates" class="ca-meter">
          Templates with a random output are not taken into account; making the rule conserving removes them.
        </div>
      </template>
      <div v-else class="ca-meter ca-render-warn">{{ unsupportedText }}</div>

      <div class="ca-inline">
        <button
          type="button"
          :disabled="!supported"
          title="replace the current rule with a rule that conserves state k, keeping every template the balance does not force"
          @click="emit('make-conserving')"
        >
          make it conserve {{ stateChar(particle) }}
        </button>
        <button v-if="canUndo" type="button" class="ca-link-btn" @click="emit('undo')">↩ back to the previous rule</button>
      </div>
      <div v-if="supported || lastChange" class="ca-meter">
        <template v-if="lastChange">{{ lastChange }}</template>
        <template v-else>
          Keeps every template the balance does not force, so the new rule stays close to the current one; each
          press picks a new random flux, so it can give a different rule.
        </template>
      </div>
    </div>
  </div>
</template>
