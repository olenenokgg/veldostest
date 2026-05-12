import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ClientShell } from "@/components/client-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtDateTime, fmtMoney, periodLabel } from "@/lib/format";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/my-bookings")({ component: () => <ClientShell><MyBookingsPage /></ClientShell> });

const STATUS: Record<string, { label: string; variant: any }> = {
  pending: { label: "Ожидает оплаты", variant: "outline" },
  paid: { label: "Оплачено", variant: "default" },
  confirmed: { label: "Подтверждено", variant: "secondary" },
  cancelled: { label: "Отменено", variant: "destructive" },
};

function MyBookingsPage() {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["my-bookings"],
    queryFn: async () => {
      const { data } = await supabase.from("bookings")
        .select("*, bike:bikes(model,serial_number)")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false });
      return data ?? [];
    },
    enabled: !!user,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Мои бронирования</h1>
        <p className="text-muted-foreground mt-1">История ваших заказов</p>
      </div>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Велосипед</TableHead><TableHead>Период</TableHead>
              <TableHead>Возврат до</TableHead><TableHead>Сумма</TableHead><TableHead>Статус</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(data ?? []).map((b: any) => (
                <TableRow key={b.id}>
                  <TableCell className="font-medium">{b.bike?.model}<div className="text-xs text-muted-foreground">{b.bike?.serial_number}</div></TableCell>
                  <TableCell>{periodLabel(b.period)}</TableCell>
                  <TableCell>{fmtDateTime(b.end_date)}</TableCell>
                  <TableCell>{fmtMoney(b.total)}</TableCell>
                  <TableCell><Badge variant={STATUS[b.status]?.variant}>{STATUS[b.status]?.label ?? b.status}</Badge></TableCell>
                </TableRow>
              ))}
              {(data ?? []).length === 0 && (
                <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">У вас пока нет бронирований</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
