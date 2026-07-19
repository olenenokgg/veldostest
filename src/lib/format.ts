export const fmtMoney = (n: number | null | undefined) =>
  new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 }).format(n ?? 0);

export const fmtDate = (d: string | Date | null | undefined) => {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("ru-RU", { day: "2-digit", month: "short", year: "numeric" });
};

export const fmtDateTime = (d: string | Date | null | undefined) => {
  if (!d) return "—";
  return new Date(d).toLocaleString("ru-RU", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
};

export const periodLabel = (p: string) =>
  ({ week_1: "1 неделя", week_2: "2 недели", month_1: "1 месяц" }[p] ?? p);

export const periodDays = (p: string) =>
  ({ week_1: 7, week_2: 14, month_1: 30 }[p] ?? 0);

export const maskPhone = (p: string | null | undefined) => {
  if (!p) return "—";
  const digits = String(p).replace(/\D/g, "");
  if (digits.length <= 4) return `••• ${digits}`;
  return `••• ${digits.slice(-4)}`;
};

/**
 * Normalize a phone string before sending it to the database.
 * The customers table enforces `^[0-9+()\-\s]{3,32}$`. We trim the input,
 * strip any characters that aren't allowed, and return null if the result
 * is empty or shorter than 3 characters. This prevents check-constraint
 * failures on stray spaces, empty strings, or accidental letters.
 */
export const normalizePhone = (p: string | null | undefined): string | null => {
  if (p == null) return null;
  let cleaned = String(p).replace(/[^0-9+()\-\s]/g, "").trim().replace(/\s+/g, " ");
  if (cleaned.length < 3 || cleaned.length > 32) return null;
  // Всегда приводим российский номер к формату +7XXXXXXXXXX (даже если ввели через 8)
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length === 11 && (digits.startsWith("8") || digits.startsWith("7"))) {
    cleaned = "+7" + digits.slice(1);
  } else if (digits.length === 10) {
    cleaned = "+7" + digits;
  }
  return cleaned;
};

export const bikeStatusLabel = (s: string) =>
  ({ available: "Доступен", rented: "В аренде", maintenance: "В ремонте", retired: "Списан" }[s] ?? s);
