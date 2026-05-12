import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtDateTime, fmtMoney, periodLabel } from "@/lib/format";
import { Trash2, Check } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/bookings")({ component: () => <AppShell><BookingsPage /></AppShell> });

const STATUS: Record<string, { label: string; variant: any }> = {
  pending: { label: "Ожидает оплаты", variant: "outline" },
  paid: { label: "Оплачено", variant: "default" },
  confirmed: { label: "Подтверждено", variant: "secondary" },
  cancelled: { label: "Отменено", variant: "destructive" },
};

function BookingsPage() {
  const qc = useQueryClient();
  const { isOwner } = useAuth();

  const { data } = useQuery({
    queryKey: ["bookings-admin"],
    queryFn: async () => {
      const { data } = await supabase.from("bookings")
        .select("*, bike:bikes(model,serial_number), profile:profiles(full_name)")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const confirm_ = async (id: string) => {
    const { error } = await supabase.from("bookings").update({ status: "confirmed" }).eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["bookings-admin"] });
    toast.success("Подтверждено");
  };

  const remove = async (id: string) => {
    if (!confirm("Удалить бронирование?")) return;
    const { error } = await supabase.from("bookings").delete().eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["bookings-admin"] });
    toast.success("Удалено");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Бронирования клиентов</h1>
        <p className="text-muted-foreground mt-1">Онлайн-заказы из клиентского портала</p>
      </div>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Клиент</TableHead><TableHead>Велосипед</TableHead><TableHead>Период</TableHead>
              <TableHead>Возврат до</TableHead><TableHead>Сумма</TableHead><TableHead>Статус</TableHead><TableHead></TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(data ?? []).map((b: any) => (
                <TableRow key={b.id}>
                  <TableCell className="font-medium">{b.profile?.full_name ?? b.user_id.slice(0, 8)}</TableCell>
                  <TableCell>{b.bike?.model}<div className="text-xs text-muted-foreground">{b.bike?.serial_number}</div></TableCell>
                  <TableCell>{periodLabel(b.period)}</TableCell>
                  <TableCell>{fmtDateTime(b.end_date)}</TableCell>
                  <TableCell>{fmtMoney(b.total)}</TableCell>
                  <TableCell><Badge variant={STATUS[b.status]?.variant}>{STATUS[b.status]?.label ?? b.status}</Badge></TableCell>
                  <TableCell className="text-right space-x-1">
                    {b.status === "paid" && (
                      <Button size="sm" variant="outline" onClick={() => confirm_(b.id)}><Check className="h-4 w-4 mr-1" /> Подтвердить</Button>
                    )}
                    {isOwner && (
                      <Button size="icon" variant="ghost" onClick={() => remove(b.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {(data ?? []).length === 0 && (
                <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">Нет бронирований</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
