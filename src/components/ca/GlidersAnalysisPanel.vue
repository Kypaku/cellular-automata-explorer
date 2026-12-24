<script setup lang="ts">
import { resolveTargetTag } from '../../utils/targetTag'
import { ref, computed } from 'vue'
import { GLIDERS_DEFAULTS, GLIDERS_TAG } from '../../constants/ca'
import type { AnalysisRunConfig, GliderCondition, TaggedRule } from '../../types/ca'
import AnalysisRunControls from './AnalysisRunControls.vue'
import TagTargetSelector from './TagTargetSelector.vue'
import TagFoundActions from './TagFoundActions.vue'

const props = defineProps<{
  stateCount: number
  mode: string
  codeMax: number
  running: boolean
  done: number
  total: number
  progress: number
  currentCode: number
  currentName?: string
  found: number
  canUndoFound?: boolean
  tags: string[]
  tagCounts: Record<string, number>
  rules: TaggedRule[]
}>()

const emit = defineEmits(['run', 'stop', 'undo-found', 'clear-tag'])

// Collapsed by default - there are many analysis blocks and expanding all of them
// makes the tags/analysis tab hard to scroll through.
const collapsed = ref(true)

const windowRows = ref(GLIDERS_DEFAULTS.window)
const starts = ref(GLIDERS_DEFAULTS.starts)
const votes = ref(GLIDERS_DEFAULTS.votes)
const minLength = ref(GLIDERS_DEFAULTS.minLength)
const maxWidth = ref(GLIDERS_DEFAULTS.maxWidth)
const gap = ref(GLIDERS_DEFAULTS.gap)
const minDrift = ref(GLIDERS_DEFAULTS.minDrift)
const condition = ref<GliderCondition>(GLIDERS_DEFAULTS.condition)

// The tag that found rules are attached to. Defaults to the built-in Gliders tag
// but the user can pick any existing tag (or type a new one) to use instead.
const targetTag = ref<string>(GLIDERS_TAG)

// Number of rules currently carrying the selected target tag.
const resolvedTargetTag = computed(() => resolveTargetTag(targetTag.value, GLIDERS_TAG))
const targetTagCount = computed(() => props.tagCounts[resolvedTargetTag.value] || 0)

const modeLabel = computed(() =>
  props.mode === 'totalistic' ? 'totalistic codes' : props.mode === 'descendants' ? 'descendants rules' : 'local rules'
)

function clampInt(value: number, min: number, max: number, fallback: number): number {
  const num = Math.floor(Number(value))
  if (Number.isNaN(num)) {
    return fallback
  }
  return Math.max(min, Math.min(max, num))
}

function onRun(config: AnalysisRunConfig): void {
  windowRows.value = clampInt(windowRows.value, 1, 2000, GLIDERS_DEFAULTS.window)
  starts.value = clampInt(starts.value, 1, 50, GLIDERS_DEFAULTS.starts)
  votes.value = clampInt(votes.value, 1, starts.value, Math.min(starts.value, GLIDERS_DEFAULTS.votes))
  minLength.value = clampInt(minLength.value, 2, 2000, GLIDERS_DEFAULTS.minLength)
  maxWidth.value = clampInt(maxWidth.value, 1, 1000, GLIDERS_DEFAULTS.maxWidth)
  gap.value = clampInt(gap.value, 0, 50, GLIDERS_DEFAULTS.gap)
  minDrift.value = clampInt(minDrift.value, 1, 1000, GLIDERS_DEFAULTS.minDrift)
  emit('run', {
    ...config,
    window: windowRows.value,
    starts: starts.value,
    votes: votes.value,
    minLength: minLength.value,
    maxWidth: maxWidth.value,
    gap: gap.value,
    minDrift: minDrift.value,
    condition: condition.value,
    targetTag: resolvedTargetTag.value,
  })
}

// Untags every rule the last completed run had tagged (does not touch earlier runs).
function onUndoFound(): void {
  emit('undo-found')
}
</script>

<template>
  <div class="ca-analysis">
    <h3 class="ca-panel-title">
      <button type="button" class="ca-panel-title--toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        <span class="ca-panel-toggle-icon" aria-hidden="true">{{ collapsed ? '▶' : '▼' }}</span> Gliders and spaceships test ({{ GLIDERS_TAG }})
      </button>
    </h3>
    <AnalysisRunControls
      v-show="!collapsed"
      :code-max="codeMax"
      :running="running"
      :done="done"
      :total="total"
      :progress="progress"
      :current-code="currentCode"
      :current-name="currentName"
      run-label="▶ run gliders test"
      :found="found"
      found-label="gliders found in"
      :tags="tags"
      :tag-counts="tagCounts"
      :rules="rules"
      :width-max="1000"
      :height-max="2000"
      :initial-width="GLIDERS_DEFAULTS.width"
      :initial-height="GLIDERS_DEFAULTS.height"
      @run="onRun"
      @stop="emit('stop')"
    >
      <template #description>
        <label class="ca-label">
          Separate run. Gliders often move over a patterned background, not an empty one, so the test
          first finds the best repeating background of the last {{ windowRows }} rows (period up to 8
          rows, possibly moving sideways) and marks the cells that differ from it. A narrow group of such
          cells (at most {{ maxWidth }} cells wide; background gaps of up to {{ gap }} cell(s) per cell of
          the rule's radius still join it) is followed from row to row until it merges, splits or
          disappears. If it lasts {{ minLength }} rows or more and moves at least {{ minDrift }} cell(s)
          relative to the background, and at least as far as it is wide, it is a glider; a column that
          pulses in place is not. Chaos also leaves such groups, but they keep
          merging and splitting. Whether a glider is visible depends on the random start, so up to
          {{ starts }} starts are tried and the tag «{{ resolvedTargetTag }}» is applied when
          {{ votes }} of them show a glider (a single-cell start is tried once). If they do not, {{ GLIDERS_DEFAULTS.proofStarts }} starts are
          searched for a narrow structure that is alone on a plain row and circles the ring for ever; one is enough. The tag is independent
          and can coexist with any class (currently {{ modeLabel }} for {{ stateCount }} states).
        </label>
      </template>

      <template #params>
        <div class="ca-inline">
          <TagTargetSelector v-model="targetTag" :tags="tags" :default-tag="GLIDERS_TAG" :running="running" />
        </div>

        <div class="ca-inline">
          <label class="ca-field">
            <span class="ca-field-cap">rows searched</span>
            <input class="ca-number" type="number" min="1" max="2000" step="1" v-model.number="windowRows" :disabled="running" />
          </label>
          <label class="ca-field">
            <span class="ca-field-cap">starts</span>
            <input class="ca-number" type="number" min="1" max="50" step="1" v-model.number="starts" :disabled="running" />
          </label>
          <label class="ca-field">
            <span class="ca-field-cap">starts with a glider</span>
            <input class="ca-number" type="number" min="1" :max="starts" step="1" v-model.number="votes" :disabled="running" />
          </label>
        </div>

        <div class="ca-inline">
          <label class="ca-field">
            <span class="ca-field-cap">min rows followed</span>
            <input class="ca-number" type="number" min="2" max="2000" step="1" v-model.number="minLength" :disabled="running" />
          </label>
          <label class="ca-field">
            <span class="ca-field-cap">max width (cells)</span>
            <input class="ca-number" type="number" min="1" max="1000" step="1" v-model.number="maxWidth" :disabled="running" />
          </label>
          <label class="ca-field">
            <span class="ca-field-cap">gap (cells)</span>
            <input class="ca-number" type="number" min="0" max="50" step="1" v-model.number="gap" :disabled="running" />
          </label>
          <label class="ca-field">
            <span class="ca-field-cap">min shift (cells)</span>
            <input class="ca-number" type="number" min="1" max="1000" step="1" v-model.number="minDrift" :disabled="running" />
          </label>
        </div>

        <div class="ca-inline ca-glider-cond">
          <span class="ca-field-cap">condition:</span>
          <label class="ca-check">
            <input
              type="checkbox"
              :checked="condition === 'all'"
              :disabled="running"
              @change="condition = 'all'"
            />
            <span>also standing ones</span>
          </label>
          <label class="ca-check">
            <input
              type="checkbox"
              :checked="condition === 'moving'"
              :disabled="running"
              @change="condition = 'moving'"
            />
            <span>moving only</span>
          </label>
          <label class="ca-check">
            <input
              type="checkbox"
              :checked="condition === 'bidirectional'"
              :disabled="running"
              @change="condition = 'bidirectional'"
            />
            <span>only gliders moving both ways</span>
          </label>
        </div>
      </template>

      <template #footer>
        <TagFoundActions
          :target-tag="resolvedTargetTag"
          :tag-count="targetTagCount"
          :found="found"
          :running="running"
          :can-undo-found="canUndoFound"
          @undo-found="onUndoFound"
          @clear-tag="(tag) => emit('clear-tag', tag)"
        />
      </template>
    </AnalysisRunControls>
  </div>
</template>
