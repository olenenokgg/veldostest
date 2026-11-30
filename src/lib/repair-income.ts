// Repair revenue recognition: a repair counts as income on completion day,
// except repairs handed over on credit, which count only on the day the debt is paid.
export function repairIncomeFilter(fromIso: string, toIso: string): string {
  const f = `"${fromIso}"`, t = `"${toIso}"`;
  return [
    `and(is_debt.eq.false,debt_paid_at.is.null,completed_at.gte.${f},completed_at.lte.${t})`,
    `and(is_debt.eq.false,debt_paid_at.gte.${f},debt_paid_at.lte.${t})`,
  ].join(",");
}
export function repairIncomeDate(r: { completed_at?: string | null; debt_paid_at?: string | null }): string | null {
  return r.debt_paid_at ?? r.completed_at ?? null;
}
