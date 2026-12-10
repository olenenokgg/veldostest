// Numbered batteries are the issued equipment; manual counts support unnumbered sets.
export function rentalBatteryCount(selected: readonly unknown[], fallback: unknown): number {
  if (selected.length > 0) return selected.length;
  const count = Number(fallback);
  return Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
}