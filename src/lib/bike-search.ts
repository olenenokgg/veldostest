const numberedQuery = /^(?:велосипед\s*)?(?:№|n(?:o\.?)?|н|#)\s*(\d+)$/i;

function numberOf(value: unknown): string | null {
  const text = String(value ?? "").trim();
  const digits = text.match(numberedQuery)?.[1] ?? text.match(/^(?:РМ-)?(\d+)$/i)?.[1];
  return digits == null ? null : digits.replace(/^0+(?=\d)/, "");
}

/** Explicit N/№ searches only bike numbers; bare numbers also match exact record numbers. */
export function matchesBikeSearch(
  query: string,
  bikeNumbers: unknown[],
  textFields: unknown[] = [],
  recordNumbers: unknown[] = [],
): boolean {
  const text = query.trim().toLowerCase();
  if (!text) return true;
  const number = numberedQuery.test(text) || /^\d+$/.test(text) ? numberOf(text) : null;
  if (number != null) {
    const numbers = numberedQuery.test(text) ? bikeNumbers : [...bikeNumbers, ...recordNumbers];
    return numbers.some((value) => numberOf(value) === number)
      || (!numberedQuery.test(text) && textFields.some((value) => String(value ?? "").replace(/[\s()+-]/g, "") === text));
  }
  return [...bikeNumbers, ...recordNumbers, ...textFields]
    .some((value) => String(value ?? "").toLowerCase().includes(text));
}