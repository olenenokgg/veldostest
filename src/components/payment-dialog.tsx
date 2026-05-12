import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { CreditCard, Lock } from "lucide-react";
import { fmtMoney } from "@/lib/format";

export function PaymentDialog({
  open, onOpenChange, amount, title, onPaid,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  amount: number;
  title: string;
  onPaid: () => Promise<void> | void;
}) {
  const [card, setCard] = useState("");
  const [exp, setExp] = useState("");
  const [cvc, setCvc] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    // имитация задержки шлюза
    await new Promise((r) => setTimeout(r, 900));
    try { await onPaid(); onOpenChange(false); }
    finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5" /> Оплата</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="rounded-lg bg-muted p-4 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">К оплате</span>
            <span className="text-2xl font-bold">{fmtMoney(amount)}</span>
          </div>
          <div className="space-y-2">
            <Label>Номер карты</Label>
            <Input value={card} onChange={(e) => setCard(e.target.value)} placeholder="4242 4242 4242 4242" required maxLength={19} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Срок</Label><Input value={exp} onChange={(e) => setExp(e.target.value)} placeholder="MM/YY" required maxLength={5} /></div>
            <div className="space-y-2"><Label>CVC</Label><Input value={cvc} onChange={(e) => setCvc(e.target.value)} placeholder="123" required maxLength={4} /></div>
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            <Lock className="h-4 w-4 mr-2" />{busy ? "Обработка…" : `Оплатить ${fmtMoney(amount)}`}
          </Button>
          <p className="text-xs text-muted-foreground text-center">Тестовый платёж · реальные деньги не списываются</p>
        </form>
      </DialogContent>
    </Dialog>
  );
}
