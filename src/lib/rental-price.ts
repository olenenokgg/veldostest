type PricedRental = {
  amount_paid?: number | null;
  document_overrides?: unknown;
};

// The agreed price is independent of money already received and extension payments.
export function rentalPrice(rental: PricedRental, extensionTotal = 0): number {
  const overrides = rental.document_overrides;
  if (overrides && typeof overrides === "object" && "rentalPrice" in overrides) {
    const price = overrides.rentalPrice;
    if (typeof price === "number" && Number.isFinite(price) && price >= 0) return price;
  }
  return Math.max(0, Number(rental.amount_paid ?? 0) - extensionTotal);
}

export function parseRentalPrice(value: string): number {
  const price = Number(value);
  if (!value.trim() || !Number.isFinite(price) || price < 0) {
    throw new Error("Укажите стоимость аренды не меньше 0 ₽");
  }
  return price;
}