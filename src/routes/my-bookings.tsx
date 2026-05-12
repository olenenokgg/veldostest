import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ClientShell } from "@/components/client-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtDateTime, fmtMoney, periodLabel } from "@/lib/format";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/my-bookings")({ component: () => <ClientShell><MyRentalsPage /></ClientShell> });

function MyRentalsPage() {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["my-rentals", user?.id],
    queryFn: async () => {
      const { data } = await supabase.from("rentals")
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
        <h1 className="text-3xl font-bold">Мои аренды</h1>
        <p className="text-muted-foreground mt-1">История ваших аренд</p>
      </div>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Велосипед</TableHead><TableHead>Период</TableHead>
              <TableHead>Возврат до</TableHead><TableHead>Сумма</TableHead><TableHead>Статус</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(data ?? []).map((r: any) => {
                const overdue = r.status === "active" && new Date(r.end_date) < new Date();
                return (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.bike?.model}<div className="text-xs text-muted-foreground">{r.bike?.serial_number}</div></TableCell>
                    <TableCell>{periodLabel(r.period)}</TableCell>
                    <TableCell>{fmtDateTime(r.end_date)}</TableCell>
                    <TableCell>{fmtMoney(r.amount_paid)}</TableCell>
                    <TableCell>
                      {r.status === "returned" ? <Badge variant="secondary">Возвращён</Badge>
                        : overdue ? <Badge variant="destructive">Просрочка</Badge>
                        : <Badge>Активна</Badge>}
                    </TableCell>
                  </TableRow>
                );
              })}
              {(data ?? []).length === 0 && (
                <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">У вас пока нет аренд</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
