// Клиент в новом ремонте ищется только по полному номеру телефона. Единственное совпадение
// форма вписывает в пустое поле имени сама; несколько совпадений или уже введённое имя —
// только подсказка с кнопкой. По части имени или номера ничего не подбирается: раньше это
// приводило к чужим данным в ремонтах.

export type LookupCustomer = { id: string; full_name: string | null; phone: string | null };

/** Последние 10 цифр номера (без +7 / 8); null, если номер введён не полностью. */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 11) return null;
  return digits.slice(-10);
}

/** Шаблон для поиска в базе номера, записанного в любом формате. */
export function phoneLikePattern(key: string): string {
  return `%${key.split("").join("%")}%`;
}

/** Клиенты с точно таким же номером, без повторов одного ФИО. */
export function customersByPhone<T extends LookupCustomer>(phone: string, customers: readonly T[]): T[] {
  const key = phoneKey(phone);
  if (!key) return [];
  const seen = new Set<string>();
  const found: T[] = [];
  for (const c of customers) {
    const name = (c.full_name ?? "").trim();
    if (!name || phoneKey(c.phone) !== key) continue;
    const id = name.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    found.push(c);
  }
  return found;
}
