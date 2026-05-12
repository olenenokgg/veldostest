import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { fmtDate } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";

export const Route = createFileRoute("/customers")({ component: () => <AppShell><CustomersPage /></AppShell> });

function CustomersPage() {
  const qc = useQueryClient();
  const { isOwner } = useAuth();
  const { data } = useQuery({
    queryKey: ["customers"],
    queryFn: async () => (await supabase.from("customers").select("*").order("created_at", { ascending: false })).data ?? [],
  });

  const remove = async (id: string) => {
    if (!confirm("Удалить клиента?")) return;
    const { error } = await supabase.from("customers").delete().eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["customers"] });
    toast.success("Удалено");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Клиенты</h1>
        <p className="text-muted-foreground mt-1">База контактов</p>
      </div>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Имя</TableHead><TableHead>Телефон</TableHead><TableHead>Заметки</TableHead><TableHead>Добавлен</TableHead>
              {isOwner && <TableHead></TableHead>}
            </TableRow></TableHeader>
            <TableBody>
              {(data ?? []).map((c: any) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.full_name}</TableCell>
                  <TableCell>{c.phone ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground text-sm">{c.notes ?? ""}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{fmtDate(c.created_at)}</TableCell>
                  {isOwner && (
                    <TableCell className="text-right">
                      <Button size="icon" variant="ghost" onClick={() => remove(c.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {(data ?? []).length === 0 && <TableRow><TableCell colSpan={isOwner ? 5 : 4} className="text-center text-muted-foreground py-8">Клиентов нет</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
