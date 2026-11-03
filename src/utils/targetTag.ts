/** Resolve the tag consistently for run actions, labels and rule counts. */
export function resolveTargetTag(targetTag: string | null | undefined, fallback: string): string {
  return String(targetTag || '').trim() || fallback
}
