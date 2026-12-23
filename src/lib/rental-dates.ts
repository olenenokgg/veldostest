const DAY_MS = 86400_000;

export function rentalDurationDays(start: string, end: string): number {
  const days = Math.round((new Date(end).getTime() - new Date(start).getTime()) / DAY_MS);
  return Number.isFinite(days) && days > 0 ? days : 1;
}

export function rentalEndForDays(start: string, days: string): Date | null {
  const count = Number(days);
  const time = new Date(start).getTime();
  if (!days.trim() || !Number.isInteger(count) || count < 1 || !Number.isFinite(time)) return null;
  return new Date(time + count * DAY_MS);
}