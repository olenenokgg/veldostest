type SwapCandidate = { id: string; location_id: string | null };

const SWAP_ROLES = ["owner", "boss", "manager"];

// Mirrors the role check in the database's swap_rental_bike, which is the real gate.
export function canSwapBike(roles: readonly string[]): boolean {
  return roles.some((role) => SWAP_ROLES.includes(role));
}

// The replacement must be another bike of the same rental point as the bike being handed back.
export function swapCandidates<T extends SwapCandidate>(bikes: readonly T[], currentBikeId: string, locationId: string | null): T[] {
  return bikes.filter((bike) => bike.id !== currentBikeId && bike.location_id === locationId);
}

export function bikeSwapDocName(contractNumber: string | null | undefined, at: Date): string {
  const number = String(contractNumber || "без_номера").replace(/[^a-zA-Zа-яА-ЯёЁ0-9_-]/g, "_");
  const pad = (n: number) => String(n).padStart(2, "0");
  return `Приложение3_Замена_велосипеда_${number}_${pad(at.getDate())}.${pad(at.getMonth() + 1)}.${at.getFullYear()}.pdf`;
}

const CONTRACT_TEXT_KEYS = ["contract", "introContract", "extraContract", "lessor", "bikeBatteryType"] as const;

// Appendix 3 repeats this rental's contract wording: its own saved edits win over the location template.
// Saved battery numbers are left out because the appendix lists the batteries the rental holds now.
export function bikeSwapOverrides(template: Record<string, unknown>, saved: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of CONTRACT_TEXT_KEYS) {
    const value = saved[key] ?? template[key];
    if (value !== undefined && value !== null) out[key] = value;
  }
  return out;
}
