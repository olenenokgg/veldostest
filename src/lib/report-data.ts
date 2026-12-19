// Чтение данных для отчётов.
// API отдаёт не больше ~1000 строк за запрос, поэтому отчёт за длинный период
// читается страницами до конца — иначе суммы молча занижаются.
export async function fetchAllRows<T = any>(query: any, pageSize = 500): Promise<T[]> {
  const rows: T[] = [];
  const ordered = query.order("id");
  for (;;) {
    const page = await ordered.range(rows.length, rows.length + pageSize - 1);
    if (page.error) throw page.error;
    const data = (page.data ?? []) as T[];
    rows.push(...data);
    if (data.length === 0) return rows;
  }
}

type ReturnRow = { damage_charge?: number | string | null; other_charge?: number | string | null };

/** Удержания и доплаты при возврате: считаются по дню возврата, как в смене. */
export function returnChargeTotals(returned: readonly ReturnRow[]) {
  return {
    damageTotal: returned.reduce((s, r) => s + Number(r.damage_charge || 0), 0),
    otherChargeTotal: returned.reduce((s, r) => s + Number(r.other_charge || 0), 0),
  };
}
