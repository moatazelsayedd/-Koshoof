/** Returns true when the licensed feature is enabled. */
export function isFeatureEnabled(
  features: Record<string, unknown>,
  key: string,
): boolean {
  const val = features[key]
  if (val === false || val === 0) return false
  return true
}

/** License limit; 0 or missing means unlimited. */
export function getFeatureLimit(
  features: Record<string, unknown>,
  key: string,
): number {
  const val = features[key]
  if (val === undefined || val === null) return 0
  const n = Number(val)
  return Number.isFinite(n) ? n : 0
}
