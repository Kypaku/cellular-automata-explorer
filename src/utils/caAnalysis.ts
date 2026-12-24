// Barrel module for the pure, framework-agnostic cellular-automaton analysis
// helpers. The implementation lives in ./analysis/*; this file re-exports the
// public API so existing imports (`from '../utils/caAnalysis'`) keep working.
export { classifyRule } from './analysis/classify'
export { evolveRows } from './analysis/evolve'
export { subAnalyzeRule } from './analysis/subAnalysis'
export { detectFields } from './analysis/fields'
export { detectGliders } from './analysis/gliders'
export { detectCustomSearch } from './analysis/customSearch'
export { buildPatternMap } from './analysis/patternMap'
export { countPatterns, matchPatterns } from './analysis/patternHighlight'
export { detectLines } from './analysis/lines'
export { detectChaos } from './analysis/chaos'
export { detectChaos2 } from './analysis/chaos2'
export { detectAllStates } from './analysis/allStates'
export { detectAgentSurvival } from './analysis/agentSurvival'
export {
  agentFitness,
  breedPopulation,
  crossoverGenomes,
  genomeKey,
  genomeLength,
  genomeToParts,
  genomeToSnapshot,
  genomeToTotalisticCode,
  jitterGenome,
  mutateGenome,
  randomGenome,
  sanitizeGenome,
  snapshotToGenome,
  tournamentPick,
} from './analysis/evolution'
export { testRuleAgainstAllTags } from './analysis/tagTest'
export type { TagTestResult } from './analysis/tagTest'
