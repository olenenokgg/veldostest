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

export const bikeStatusLabel = (s: string) =>
  ({ available: "Доступен", rented: "В аренде", maintenance: "В ремонте", retired: "Списан" }[s] ?? s);
