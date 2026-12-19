// Продажи запчастей и списания для отчётов.
// Списание убирает товар со склада, но не входит ни в выручку, ни в себестоимость проданного,
// поэтому не уменьшает прибыль. Старые «продажи за 0 ₽» считаются списаниями.
import { commissionFor } from "./finance";

type SaleRow = {
  payment_source?: string | null;
  payment_splits?: unknown;
  quantity?: number | string | null;
  total?: number | string | null;
  unit_price?: number | string | null;
  unit_cost?: number | string | null;
  product?: { cost?: number | string | null; price?: number | string | null } | null;
};
type WriteoffRow = { qty?: number | string | null; product?: { cost?: number | string | null } | null };

const qtyOf = (r: SaleRow) => Number(r.quantity || 0);

export const saleRevenue = (r: SaleRow) =>
  r.total != null ? Number(r.total) : Number(r.unit_price ?? r.product?.price ?? 0) * qtyOf(r);

export const saleUnitCost = (r: SaleRow) => (r.unit_cost != null ? Number(r.unit_cost) : Number(r.product?.cost ?? 0));

export const isWriteoffSale = (r: SaleRow) => saleRevenue(r) <= 0;

export const WRITEOFF_INSTEAD_OF_FREE_SALE = "Продажа за 0 ₽ не оформляется. Чтобы убрать товар со склада без оплаты, нажмите «Списать».";

/** Сообщение об ошибке, если продажу нельзя оформить, иначе null. */
export const saleAmountError = (total: number) => (total > 0 ? null : WRITEOFF_INSTEAD_OF_FREE_SALE);

export function salesSummary<T extends SaleRow>(rows: readonly T[], writeoffs: readonly WriteoffRow[] = []) {
  const sold = rows.filter((r) => !isWriteoffSale(r));
  const free = rows.filter(isWriteoffSale);
  const salesTotal = sold.reduce((s, r) => s + saleRevenue(r), 0);
  const salesCost = sold.reduce((s, r) => s + saleUnitCost(r) * qtyOf(r), 0);
  return {
    sold,
    itemsSold: sold.reduce((s, r) => s + qtyOf(r), 0),
    salesCount: sold.length,
    salesTotal,
    salesCost,
    salesProfit: salesTotal - salesCost,
    writtenOffQty: free.reduce((s, r) => s + qtyOf(r), 0) + writeoffs.reduce((s, w) => s + Number(w.qty || 0), 0),
    writtenOffCost:
      free.reduce((s, r) => s + saleUnitCost(r) * qtyOf(r), 0) +
      writeoffs.reduce((s, w) => s + Number(w.qty || 0) * Number(w.product?.cost ?? 0), 0),
  };
}

/** Комиссия за приём оплаты (Безналичные, Карта, Qr) с проданного; наличные и списания — без комиссии. */
export const salesCommission = (rows: readonly SaleRow[]) =>
  rows.filter((r) => !isWriteoffSale(r)).reduce((s, r) => s + commissionFor(r.payment_source, r.payment_splits, saleRevenue(r)), 0);
