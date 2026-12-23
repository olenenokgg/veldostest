export type PaymentSource = "yandex_pro" | "qr" | "cash" | string | null | undefined;
export type PaymentSplit = { source: string; amount: number };

export const YANDEX_PRO_COMMISSION_RATE = 5 / 100;
export const QR_COMMISSION_RATE = 0.8 / 100;
export const CARD_COMMISSION_RATE = 2.3 / 100;

/** Значение payment_source, когда оплата разделена на несколько способов. */
export const MIXED_PAYMENT = "mixed";

export const PAYMENT_SOURCES = ["cash", "yandex_pro", "bank_transfer", "card", "qr"];

export const PAYMENT_LABELS: Record<string, string> = {
  yandex_pro: "Яндекс Про",
  bank_transfer: "Безналичная оплата",
  qr: "Qr",
  card: "Карта",
  cash: "Наличные",
  mixed: "Смешанная оплата",
};

export const paymentCommissionRate = (source: PaymentSource) => {
  if (source === "yandex_pro") return YANDEX_PRO_COMMISSION_RATE;
  if (source === "qr") return QR_COMMISSION_RATE;
  if (source === "card") return CARD_COMMISSION_RATE;
  return 0;
};

export const paymentCommission = (source: PaymentSource, gross: number) =>
  Math.max(0, Number(gross) || 0) * paymentCommissionRate(source);

export const cleanSplits = (splits: unknown): PaymentSplit[] =>
  (Array.isArray(splits) ? splits : [])
    .map((s: any) => ({ source: String(s?.source ?? ""), amount: Number(s?.amount) || 0 }))
    .filter((s) => s.source && s.source !== MIXED_PAYMENT && s.amount > 0);

/**
 * Делит сумму операции по способам оплаты. Если сохранено разделение —
 * сумма распределяется пропорционально ему (итог всегда равен amount).
 */
export const paymentParts = (source: PaymentSource, splits: unknown, amount: number): PaymentSplit[] => {
  const a = Number(amount) || 0;
  const parts = cleanSplits(splits);
  const total = parts.reduce((s, p) => s + p.amount, 0);
  if (!parts.length || total <= 0) return [{ source: source && source !== MIXED_PAYMENT ? String(source) : "cash", amount: a }];
  if (Math.abs(total - a) < 0.005) return parts;
  return parts.map((p) => ({ source: p.source, amount: (a * p.amount) / total }));
};

export const amountBySource = (src: string, source: PaymentSource, splits: unknown, amount: number) =>
  paymentParts(source, splits, amount).reduce((s, p) => s + (p.source === src ? p.amount : 0), 0);

export const commissionFor = (source: PaymentSource, splits: unknown, amount: number) =>
  paymentParts(source, splits, amount).reduce((s, p) => s + paymentCommission(p.source, p.amount), 0);

/** Подпись способа оплаты, для разделённой — «Наличные 2 000 ₽ + Карта 2 500 ₽». */
export const paymentLabelOf = (source: PaymentSource, splits?: unknown) => {
  const parts = cleanSplits(splits);
  if (parts.length > 1 || source === MIXED_PAYMENT) {
    if (!parts.length) return PAYMENT_LABELS.mixed;
    return parts.map((p) => `${PAYMENT_LABELS[p.source] ?? p.source} ${Math.round(p.amount).toLocaleString("ru-RU")} ₽`).join(" + ");
  }
  if (!source) return "—";
  return PAYMENT_LABELS[String(source)] ?? String(source);
};

/** Значения для сохранения: payment_source + payment_splits. */
export const paymentFields = (source: string, splits: PaymentSplit[]) => {
  if (source !== MIXED_PAYMENT) return { payment_source: source, payment_splits: [] as PaymentSplit[] };
  const parts = cleanSplits(splits);
  if (parts.length === 1) return { payment_source: parts[0].source, payment_splits: [] as PaymentSplit[] };
  return { payment_source: MIXED_PAYMENT, payment_splits: parts };
};

/** Проверка: разделённая оплата должна совпадать с суммой. Возвращает текст ошибки или null. */
export const splitError = (source: string, splits: PaymentSplit[], amount: number) => {
  if (source !== MIXED_PAYMENT) return null;
  const parts = cleanSplits(splits);
  if (!parts.length) return "Укажите суммы по способам оплаты";
  const total = parts.reduce((s, p) => s + p.amount, 0);
  if (Math.abs(total - (Number(amount) || 0)) > 0.5)
    return `Сумма частей (${Math.round(total)} ₽) не равна сумме оплаты (${Math.round(Number(amount) || 0)} ₽)`;
  return null;
};

/** Оплата доплат при возврате: отдельные части, не смешанные с оплатой аренды. */
export const returnPaymentFields = (source: string, splits: PaymentSplit[], amount: number) => {
  const payment = paymentFields(source, splits);
  return {
    damage_payment_source: amount > 0 ? payment.payment_source : null,
    damage_payment_splits: amount > 0 ? payment.payment_splits : [],
  };
};
