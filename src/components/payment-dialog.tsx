import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { CreditCard, Lock, Wallet } from "lucide-react";
import { fmtMoney } from "@/lib/format";

export function PaymentDialog({
  open, onOpenChange, amount, title, onPaid,
  balance, onPaidWithBalance,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  amount: number;
  title: string;
  onPaid: () => Promise<void> | void;
  /** If provided, shows a "Pay from balance" tab. */
  balance?: number;
  onPaidWithBalance?: () => Promise<void> | void;
}) {
  const [card, setCard] = useState("");
  const [exp, setExp] = useState("");
  const [cvc, setCvc] = useState("");
  const [busy, setBusy] = useState(false);

  const balanceAvailable = typeof balance === "number" && !!onPaidWithBalance;
  const canUseBalance = balanceAvailable && (balance as number) >= amount;
  const [tab, setTab] = useState<"balance" | "card">(canUseBalance ? "balance" : "card");

  const submitCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await new Promise((r) => setTimeout(r, 900)); // имитация шлюза
    try { await onPaid(); onOpenChange(false); }
    finally { setBusy(false); }
  };

  const submitBalance = async () => {
    if (!onPaidWithBalance) return;
    setBusy(true);
    try { await onPaidWithBalance(); onOpenChange(false); }
    finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5" /> Оплата</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>

        <div className="rounded-lg bg-muted p-4 flex items-center justify-between">
          <span className="text-sm text-muted-foreground">К оплате</span>
          <span className="text-2xl font-bold">{fmtMoney(amount)}</span>
        </div>

        {balanceAvailable ? (
          <Tabs value={tab} onValueChange={(v) => setTab(v as any)} className="w-full">
            <TabsList className="grid grid-cols-2 w-full">
              <TabsTrigger value="balance"><Wallet className="h-4 w-4 mr-1" /> С баланса</TabsTrigger>
              <TabsTrigger value="card"><CreditCard className="h-4 w-4 mr-1" /> Картой</TabsTrigger>
            </TabsList>

            <TabsContent value="balance" className="space-y-3 pt-2">
              <div className="rounded-lg border p-3 flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Текущий баланс</span>
                <span className="font-semibold">{fmtMoney(balance as number)}</span>
              </div>
              {!canUseBalance && (
                <p className="text-sm text-destructive">Недостаточно средств на балансе. Пополните или оплатите картой.</p>
              )}
              <Button className="w-full" disabled={!canUseBalance || busy} onClick={submitBalance}>
                <Wallet className="h-4 w-4 mr-2" />{busy ? "Списание…" : `Списать ${fmtMoney(amount)} с баланса`}
              </Button>
            </TabsContent>

            <TabsContent value="card" className="pt-2">
              <CardForm card={card} setCard={setCard} exp={exp} setExp={setExp} cvc={cvc} setCvc={setCvc} amount={amount} busy={busy} onSubmit={submitCard} />
            </TabsContent>
          </Tabs>
        ) : (
          <CardForm card={card} setCard={setCard} exp={exp} setExp={setExp} cvc={cvc} setCvc={setCvc} amount={amount} busy={busy} onSubmit={submitCard} />
        )}

        <p className="text-xs text-muted-foreground text-center">Тестовый платёж · реальные деньги не списываются</p>
      </DialogContent>
    </Dialog>
  );
}

function CardForm({
  card, setCard, exp, setExp, cvc, setCvc, amount, busy, onSubmit,
}: any) {
  return (
    <form onSubmit={onSubmit} className="space-y-3">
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
    </form>
  );
}
