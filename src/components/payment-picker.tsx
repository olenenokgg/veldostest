import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MIXED_PAYMENT, PAYMENT_LABELS, type PaymentSplit } from "@/lib/finance";
import { Plus, X } from "lucide-react";

type Props = {
  value: string;
  splits: PaymentSplit[];
  onChange: (value: string, splits: PaymentSplit[]) => void;
  /** Общая сумма оплаты — для подсказки и автозаполнения остатка. */
  total?: number;
  sources?: string[];
};

const DEFAULT_SOURCES = ["yandex_pro", "qr", "card", "cash"];

/** Выбор способа оплаты с вариантом «Несколько способов» (часть картой, часть наличными и т.п.). */
export function PaymentPicker({ value, splits, onChange, total, sources = DEFAULT_SOURCES }: Props) {
  const isMixed = value === MIXED_PAYMENT;
  const sum = splits.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const t = Number(total) || 0;

  const setValue = (v: string) => {
    if (v === MIXED_PAYMENT && !splits.length) {
      onChange(v, [
        { source: "cash", amount: 0 },
        { source: sources.includes("card") ? "card" : sources[0], amount: t },
      ]);
    } else onChange(v, splits);
  };
  const update = (i: number, patch: Partial<PaymentSplit>) =>
    onChange(value, splits.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  return (
    <div className="space-y-2">
      <Select value={value} onValueChange={setValue}>
        <SelectTrigger><SelectValue placeholder="Выберите" /></SelectTrigger>
        <SelectContent>
          {sources.map((s) => <SelectItem key={s} value={s}>{PAYMENT_LABELS[s] ?? s}</SelectItem>)}
          <SelectItem value={MIXED_PAYMENT}>{PAYMENT_LABELS.mixed}</SelectItem>
        </SelectContent>
      </Select>
      {isMixed && (
        <div className="rounded-md border p-2 space-y-2">
          {splits.map((p, i) => (
            <div key={i} className="flex gap-2 items-center">
              <Select value={p.source} onValueChange={(v) => update(i, { source: v })}>
                <SelectTrigger className="flex-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {sources.map((s) => <SelectItem key={s} value={s}>{PAYMENT_LABELS[s] ?? s}</SelectItem>)}
                </SelectContent>
              </Select>
              <Input
                type="number" step="0.01" className="w-32" value={p.amount === 0 ? "" : String(p.amount)} placeholder="₽"
                onChange={(e) => update(i, { amount: Number(e.target.value) || 0 })}
              />
              {splits.length > 1 && (
                <Button type="button" size="icon" variant="ghost" onClick={() => onChange(value, splits.filter((_, j) => j !== i))}>
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          ))}
          <div className="flex items-center justify-between gap-2">
            <Button type="button" size="sm" variant="outline"
              onClick={() => onChange(value, [...splits, { source: "cash", amount: Math.max(0, t - sum) }])}>
              <Plus className="h-4 w-4 mr-1" />Ещё способ
            </Button>
            {total != null && (
              <span className={`text-xs ${Math.abs(sum - t) > 0.5 ? "text-destructive" : "text-muted-foreground"}`}>
                {Math.round(sum).toLocaleString("ru-RU")} из {Math.round(t).toLocaleString("ru-RU")} ₽
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
