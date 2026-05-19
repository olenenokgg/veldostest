import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ClientShell } from "@/components/client-shell";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Bike } from "lucide-react";
import { fmtMoney, periodDays, periodLabel } from "@/lib/format";
import { PaymentDialog } from "@/components/payment-dialog";
import { useAuth } from "@/lib/auth";
import { useClientCity } from "@/lib/client-city";
import { toast } from "sonner";

export const Route = createFileRoute("/book")({ component: () => <ClientShell><BookPage /></ClientShell> });

const PERIODS = ["week_1", "week_2", "month_1"] as const;
type Period = typeof PERIODS[number];

const priceFor = (b: any, p: Period) =>
  Number(p === "week_1" ? b.price_week_1 : p === "week_2" ? b.price_week_2 : b.price_month_1) || 0;

function BookPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { cityLocationIds, cities, cityId, locations } = useClientCity();
  const cityName = cities.find((c) => c.id === cityId)?.name;
  const ids = cityLocationIds.length ? cityLocationIds : ["00000000-0000-0000-0000-000000000000"];
  const locById = new Map(locations.map((l: any) => [l.id, l]));
  const [selected, setSelected] = useState<{ bike: any; period: Period } | null>(null);
  const [periods, setPeriods] = useState<Record<string, Period>>({});

  const { data: bikes } = useQuery({
    queryKey: ["bikes-available-public", ids.join(",")],
    enabled: !!cityId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_available_bikes", { _location_ids: ids });
      if (error) throw error;
      return (data ?? []).slice().sort((a: any, b: any) => String(a.model).localeCompare(String(b.model)));
    },
  });

  const { data: profile, refetch: refetchProfile } = useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("balance").eq("id", user!.id).maybeSingle();
      return data;
    },
  });

  const createRental = async (total: number) => {
    if (!selected || !user) return false;
    const period = selected.period;
    const end = new Date(Date.now() + periodDays(period) * 86400_000).toISOString();
    const { error } = await supabase.from("rentals").insert({
      user_id: user.id, bike_id: selected.bike.id, period: period as any,
      end_date: end, amount_paid: total, status: "active",
    });
    if (error) { toast.error(error.message); return false; }
    qc.invalidateQueries({ queryKey: ["bikes-available-public"] });
    qc.invalidateQueries({ queryKey: ["my-rentals"] });
    qc.invalidateQueries({ queryKey: ["rentals"] });
    setSelected(null);
    return true;
  };

  const handlePaid = async () => {
    if (!selected) return;
    const total = priceFor(selected.bike, selected.period);
    if (await createRental(total)) toast.success("Аренда оформлена и оплачена картой!");
  };

  const handlePaidWithBalance = async () => {
    if (!selected || !user) return;
    const total = priceFor(selected.bike, selected.period);
    const current = Number(profile?.balance ?? 0);
    if (current < total) { toast.error("Недостаточно средств на балансе"); return; }
    const { error } = await supabase.from("profiles").update({ balance: current - total }).eq("id", user.id);
    if (error) { toast.error(error.message); return; }
    if (await createRental(total)) {
      toast.success(`Аренда оплачена с баланса (${fmtMoney(total)})`);
      refetchProfile();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Забронировать велосипед</h1>
        <p className="text-muted-foreground mt-1">Выберите модель, период и оплатите онлайн{cityName ? ` · ${cityName}` : ""}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(bikes ?? []).map((b: any) => {
          const p = periods[b.id] ?? "week_1";
          const total = priceFor(b, p);
          return (
            <Card key={b.id} className="flex flex-col overflow-hidden">
              {b.image_url && (
                <img src={b.image_url} alt={b.model} className="h-40 w-full object-cover" />
              )}
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2"><Bike className="h-5 w-5 text-primary" /> {b.model}</CardTitle>
                  <Badge variant="secondary">Доступен</Badge>
                </div>
                <CardDescription>
                  {b.serial_number ?? ""}
                  {(() => {
                    const loc = locById.get(b.location_id) as any;
                    if (!loc) return null;
                    return (
                      <span className="block mt-1 text-foreground">
                        Пункт выдачи: <span className="font-medium">{loc.name}</span>
                        {loc.address && <span className="text-muted-foreground"> · {loc.address}</span>}
                      </span>
                    );
                  })()}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 flex-1 flex flex-col">
                <div className="text-sm space-y-1 text-muted-foreground">
                  <div className="flex justify-between"><span>1 неделя</span><span>{fmtMoney(b.price_week_1)}</span></div>
                  <div className="flex justify-between"><span>2 недели</span><span>{fmtMoney(b.price_week_2)}</span></div>
                  <div className="flex justify-between"><span>1 месяц</span><span>{fmtMoney(b.price_month_1)}</span></div>
                </div>
                <div className="space-y-2 mt-auto">
                  <Select value={p} onValueChange={(v) => setPeriods((s) => ({ ...s, [b.id]: v as Period }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {PERIODS.map((x) => <SelectItem key={x} value={x}>{periodLabel(x)} — {fmtMoney(priceFor(b, x))}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Итого:</span>
                    <span className="text-lg font-bold">{fmtMoney(total)}</span>
                  </div>
                  <Button className="w-full" disabled={total <= 0} onClick={() => setSelected({ bike: b, period: p })}>
                    {total <= 0 ? "Цена не задана" : "Забронировать и оплатить"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
        {(bikes ?? []).length === 0 && (
          <p className="text-muted-foreground col-span-full text-center py-12">Сейчас нет доступных велосипедов</p>
        )}
      </div>

      {selected && (
        <PaymentDialog
          open={!!selected}
          onOpenChange={(v) => !v && setSelected(null)}
          amount={priceFor(selected.bike, selected.period)}
          title={`${selected.bike.model} · ${periodLabel(selected.period)}`}
          onPaid={handlePaid}
          balance={Number(profile?.balance ?? 0)}
          onPaidWithBalance={handlePaidWithBalance}
        />
      )}
    </div>
  );
}
