import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtMoney } from "@/lib/format";
import { Wallet, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useLocationCtx } from "@/lib/location-context";

export const Route = createFileRoute("/expenses")({
  component: () => (
    <AppShell>
      <ExpensesPage />
    </AppShell>
  ),
});

function ExpensesPage() {
  const qc = useQueryClient();
  const { user, isOwner, isManager } = useAuth();
  const canSeeAuthor = isOwner || isManager;
  const { locationId, cityId, locations } = useLocationCtx();
  const cityLocationIds = useMemo(
    () => locations.filter((l) => l.city_id === cityId).map((l) => l.id),
    [locations, cityId],
  );
  const noLocations = locations.length === 0;
  const [open, setOpen] = useState(false);

  const { data: expenses } = useQuery({
    queryKey: ["expenses", locationId ?? cityId, cityLocationIds.join(",")],
    queryFn: async () => {
      let q = (supabase.from("expenses") as any)
        .select("*")
        .order("spent_at", { ascending: false })
        .limit(300);
      if (locationId) q = q.eq("location_id", locationId);
      else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });

  const creatorIds = useMemo(
    () => Array.from(new Set((expenses ?? []).map((e: any) => e.created_by).filter(Boolean))) as string[],
    [expenses],
  );

  const { data: creators } = useQuery({
    queryKey: ["expense-creators", creatorIds.join(",")],
    enabled: creatorIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", creatorIds);
      if (error) throw error;
      const map: Record<string, string> = {};
      (data ?? []).forEach((p: any) => {
        if (p.full_name) map[p.id] = p.full_name;
      });
      return map;
    },
  });

  const total = (expenses ?? []).reduce((s: number, e: any) => s + Number(e.amount || 0), 0);

  const remove = async (id: string) => {
    const { error } = await (supabase.from("expenses") as any).delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Расход удалён");
    qc.invalidateQueries({ queryKey: ["expenses"] });
    qc.invalidateQueries({ queryKey: ["report"] });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Прочие расходы</h1>
          <p className="text-muted-foreground mt-1">
            {noLocations
              ? "Сначала добавьте пункт выдачи"
              : "Мелкие траты из кассы — вычитаются из общей прибыли в отчётах"}
          </p>
        </div>
        {!noLocations && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <Wallet className="h-4 w-4 mr-2" /> Новый расход
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Новый расход</DialogTitle>
              </DialogHeader>
              <ExpenseForm
                userId={user?.id ?? ""}
                locationId={locationId ?? cityLocationIds[0] ?? null}
                onDone={() => {
                  setOpen(false);
                  qc.invalidateQueries({ queryKey: ["expenses"] });
                  qc.invalidateQueries({ queryKey: ["report"] });
                }}
              />
            </DialogContent>
          </Dialog>
        )}
      </div>

      <Card>
        <CardContent className="p-4 flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">Итого расходов (показанный список)</span>
          <span className="text-2xl font-bold">{fmtMoney(total)}</span>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Дата</TableHead>
                <TableHead>Категория</TableHead>
                <TableHead>Сумма</TableHead>
                <TableHead>Комментарий</TableHead>
                {canSeeAuthor && <TableHead>Кто добавил</TableHead>}
                {isOwner && <TableHead className="w-10" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(expenses ?? []).length === 0 && (
                <TableRow>
                  <TableCell colSpan={4 + (canSeeAuthor ? 1 : 0) + (isOwner ? 1 : 0)} className="text-center text-muted-foreground py-8">
                    Расходов пока нет
                  </TableCell>
                </TableRow>
              )}
              {(expenses ?? []).map((e: any) => (
                <TableRow key={e.id}>
                  <TableCell>{new Date(e.spent_at).toLocaleString("ru-RU")}</TableCell>
                  <TableCell>{e.category || "—"}</TableCell>
                  <TableCell className="font-medium">{fmtMoney(e.amount)}</TableCell>
                  <TableCell className="text-muted-foreground">{e.note ?? ""}</TableCell>
                  {canSeeAuthor && (
                    <TableCell>{(e.created_by && creators?.[e.created_by]) || "—"}</TableCell>
                  )}
                  {isOwner && (
                    <TableCell>
                      <Button variant="ghost" size="icon" onClick={() => remove(e.id)} title="Удалить">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function ExpenseForm({
  userId,
  locationId,
  onDone,
}: {
  userId: string;
  locationId: string | null;
  onDone: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [note, setNote] = useState("");
  const [spentAt, setSpentAt] = useState(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const sum = Number(amount);
    if (!sum || sum <= 0) {
      toast.error("Укажите сумму расхода");
      return;
    }
    setSaving(true);
    const { error } = await (supabase.from("expenses") as any).insert({
      amount: sum,
      category: category.trim() || null,
      note: note.trim() || null,
      spent_at: new Date(spentAt).toISOString(),
      location_id: locationId,
      created_by: userId,
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Расход добавлен");
    onDone();
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Сумма, ₽</Label>
        <Input
          type="number"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="500"
        />
      </div>
      <div className="space-y-2">
        <Label>Категория</Label>
        <Input
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Расходники, клей, хозтовары…"
        />
      </div>
      <div className="space-y-2">
        <Label>Дата и время</Label>
        <Input type="datetime-local" value={spentAt} onChange={(e) => setSpentAt(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label>Комментарий</Label>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
      </div>
      <Button className="w-full" onClick={submit} disabled={saving}>
        {saving ? "Сохранение…" : "Добавить расход"}
      </Button>
    </div>
  );
}
