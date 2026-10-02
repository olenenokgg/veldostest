export type PaymentSource = "yandex_pro" | "qr" | "cash" | string | null | undefined;

export const YANDEX_PRO_COMMISSION_RATE = 5 / 100;
export const QR_COMMISSION_RATE = 0.8 / 100;
export const CARD_COMMISSION_RATE = 2.3 / 100;

export const paymentCommissionRate = (source: PaymentSource) => {
  if (source === "yandex_pro") return YANDEX_PRO_COMMISSION_RATE;
  if (source === "qr") return QR_COMMISSION_RATE;
  if (source === "card") return CARD_COMMISSION_RATE;
  return 0;
};

export const paymentCommission = (source: PaymentSource, gross: number) =>
  Math.max(0, Number(gross) || 0) * paymentCommissionRate(source);