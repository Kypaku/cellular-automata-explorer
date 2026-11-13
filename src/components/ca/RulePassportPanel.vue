<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useCa03Task } from '../../composables/useCa03Task'
import type { Ca03RuleApi } from '../../composables/useCa03Rule'
import { FAMOUS_RULES, WOLFRAM_CLASS_NAMES } from '../../constants/famousRules'
import { describePassport, galleryMatch, passportFacts } from '../../utils/ca03/passport'
import type { PassportMember } from '../../utils/ca03/tasks'
import Ca03Fact from './Ca03Fact.vue'

const props = defineProps<{
  api: Ca03RuleApi
  /** Library tags of the current rule, when the page has a tag library. */
  tags?: readonly string[]
}>()
const { blocked, rule, caveat, canUndo, lastChange, changedBy, label } = props.api

const collapsed = ref(true)
const passport = useCa03Task<'passport'>()

watch(
  () => (collapsed.value ? null : rule.value),
  (value) => {
    passport.clear()
    if (value) passport.run({ kind: 'passport', rule: value })
  },
)

const fixed = (value: number, digits = 3) => (Number.isFinite(value) ? value.toFixed(digits) : '—')

const result = computed(() => {
  const r = passport.result.value
  return r && 'members' in r ? r : null
})
const limit = computed(() => {
  const r = passport.result.value
  return r && 'tooLarge' in r ? r.tooLarge : ''
})
const surj = computed(() => {
  const s = result.value?.surjectivity
  return s && 'surjective' in s ? s : null
})
const surjLimit = computed(() => {
  const s = result.value?.surjectivity
  return s && 'tooLarge' in s ? s.tooLarge : ''
})
const gallery = computed(() => {
  const r = result.value
  const current = rule.value
  return r && current ? galleryMatch(r.members, current.k, current.n, FAMOUS_RULES) : null
})
const summary = computed(() => (result.value ? describePassport(passportFacts(result.value, gallery.value)) : ''))

function memberText(member: PassportMember, index: number): string {
  const via = member.via.includes('identity') ? 'this rule' : member.via[0]
  return `${member.label} (${via}${index === 0 ? ', canonical' : ''})`
}

const classNote = computed(() => {
  const r = result.value
  if (!r) return ''
  const notes = [r.members.length === 1 ? 'alone in its class' : `${r.members.length} rules in the class`]
  if (r.mirrorSelf) notes.push('left-right symmetric')
  if (r.complementSelf) notes.push('self-complementary')
  return notes.join('; ')
})

function applyMember(member: PassportMember): void {
  const current = rule.value
  if (current) props.api.applyRule({ k: current.k, n: current.n, table: member.table }, member.label, 'passport')
}
</script>

<template>
  <div class="ca-analysis">
    <h3 class="ca-panel-title">
      <button type="button" class="ca-panel-title--toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        <span class="ca-panel-toggle-icon" aria-hidden="true">{{ collapsed ? '▶' : '▼' }}</span> Rule passport
      </button>
    </h3>
    <div v-if="!collapsed" class="ca-control ca-control--wide">
      <div v-if="blocked" class="ca-meter">{{ blocked }}</div>
      <template v-else>
        <label class="ca-label">One card for {{ label }}: its class, the main numbers and what they say.</label>
        <div v-if="caveat" class="ca-meter">{{ caveat }}</div>
        <div v-if="passport.error.value" class="ca-meter ca-render-warn">{{ passport.error.value }}</div>
        <div v-if="limit" class="ca-meter">{{ limit }}</div>
        <div v-if="!result && passport.status.value === 'pending'" class="ca-meter">Calculating…</div>
        <template v-if="result">
          <Ca03Fact topic="passportSummary">
            <p class="ca03-passport-text">{{ summary }}</p>
          </Ca03Fact>
          <Ca03Fact topic="passportClass">
            <div class="ca-inline ca03-wrap">
              <button
                v-for="(member, i) in result.members"
                :key="member.table.join('')"
                type="button"
                :disabled="member.via.includes('identity')"
                :title="member.via.includes('identity') ? 'this is the current rule' : `apply ${member.label}`"
                @click="applyMember(member)"
              >
                {{ memberText(member, i) }}
              </button>
            </div>
            <span class="ca-meter">{{ classNote }}</span>
          </Ca03Fact>
          <div class="ca03-facts">
            <Ca03Fact topic="wolframClass">
              <template v-if="gallery">
                <strong class="ca03-num">{{ gallery.rule.wolframClass }}</strong>
                <span class="ca-meter">
                  {{ WOLFRAM_CLASS_NAMES[gallery.rule.wolframClass] }}, {{ gallery.same ? `${gallery.rule.name} in the gallery` : `as its equivalent ${gallery.rule.name}` }}
                </span>
              </template>
              <span v-else class="ca-meter">not in the famous-rules gallery</span>
            </Ca03Fact>
            <Ca03Fact topic="lambda">
              <strong class="ca03-num">{{ fixed(result.lambda) }}</strong>
            </Ca03Fact>
            <Ca03Fact topic="zParam">
              <strong class="ca03-num">{{ fixed(result.z.left) }} / {{ fixed(result.z.right) }}</strong>
              <span class="ca-meter">Z_left / Z_right; Z is the larger</span>
            </Ca03Fact>
            <Ca03Fact topic="surjective">
              <template v-if="surj">
                <span class="ca-count-chip" :class="surj.surjective ? 'ca-sub-ok' : 'ca-sub-miss'">{{ surj.surjective ? 'surjective' : 'not surjective' }}</span>
                <span class="ca-meter">{{ surj.injective ? 'and reversible' : 'not reversible' }}</span>
              </template>
              <span v-else class="ca-meter">{{ surjLimit }}</span>
            </Ca03Fact>
            <Ca03Fact v-if="tags" topic="ruleTags">
              <div v-if="tags.length" class="ca-inline ca03-wrap">
                <span v-for="tag in tags" :key="tag" class="ca-count-chip">{{ tag }}</span>
              </div>
              <span v-else class="ca-meter">no tags saved for this rule</span>
            </Ca03Fact>
          </div>
        </template>
        <div v-if="changedBy === 'passport'" class="ca-inline">
          <button v-if="canUndo" type="button" class="ca-link-btn" @click="api.undo()">↩ back to the previous rule</button>
          <span class="ca-meter">{{ lastChange }}</span>
        </div>
      </template>
    </div>
  </div>
</template>
