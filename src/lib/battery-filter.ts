import { matchesBikeSearch } from "./bike-search";

export function matchesBatteryFilter(
  battery: { number?: string | null; type?: string | null; notes?: string | null; status?: string | null },
  search: string,
  status: string,
  type: string,
): boolean {
  return (status === "all" || battery.status === status)
    && (type === "all" || battery.type === type)
    && matchesBikeSearch(search, [battery.number], [battery.type, battery.notes]);
}