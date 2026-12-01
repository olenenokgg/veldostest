// Город в шапке договора: берётся из города точки проката, а не пишется вручную.
export const FALLBACK_CITY = "Москва";

export function contractCityLine(city?: string | null): string {
  return `г. ${city || FALLBACK_CITY}`;
}
