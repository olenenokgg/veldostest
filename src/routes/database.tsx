import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/lib/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Search, Users, Bike, Package } from "lucide-react";
import { fmtMoney, maskPhone } from "@/lib/format";

export const Route = createFileRoute("/database")({
  component: () => <AppShell><DatabasePage /></AppShell>,
});

const bikeStatusLabel: Record<string, string> = {
  available: "Свободен", rented: "В аренде", maintenance: "Ремонт", retired: "Списан",
};

function DatabasePage() {
  const { isOwner } = useAuth();
  const [q, setQ] = useState("");

  const { data: customers } = useQuery({
    queryKey: ["db-customers"],
    queryFn: async () => (await supabase.from("customers").select("id,full_name,phone,additional_phone").order("full_name")).data ?? [],
  });
  const { data: bikes } = useQuery({
    queryKey: ["db-bikes"],
    queryFn: async () => (await supabase.from("bikes").select("id,model,serial_number,color,status").order("model")).data ?? [],
  });
  const { data: products } = useQuery({
    queryKey: ["db-products"],
    queryFn: async () => (await supabase.from("products").select("id,name,sku,price,stock").order("name")).data ?? [],
  });

  const s = q.trim().toLowerCase();
  const fc = useMemo(() => (customers ?? []).filter((c: any) =>
    !s || (c.full_name ?? "").toLowerCase().includes(s) || (c.phone ?? "").toLowerCase().includes(s)), [customers, s]);
  const fb = useMemo(() => (bikes ?? []).filter((b: any) =>
    !s || (b.model ?? "").toLowerCase().includes(s) || (b.serial_number ?? "").toLowerCase().includes(s)), [bikes, s]);
  const fp = useMemo(() => (products ?? []).filter((p: any) =>
    !s || (p.name ?? "").toLowerCase().includes(s) || (p.sku ?? "").toLowerCase().includes(s)), [products, s]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">База</h1>
        <p className="text-muted-foreground mt-1">Основная информация: клиенты, велосипеды, склад.</p>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск…" className="pl-9" />
      </div>

      <Tabs defaultValue="customers">
        <TabsList>
          <TabsTrigger value="customers"><Users className="h-4 w-4 mr-1" /> Клиенты ({fc.length})</TabsTrigger>
          <TabsTrigger value="bikes"><Bike className="h-4 w-4 mr-1" /> Велосипеды ({fb.length})</TabsTrigger>
          <TabsTrigger value="products"><Package className="h-4 w-4 mr-1" /> Склад ({fp.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="customers">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow>
                <TableHead>ФИО</TableHead>
                <TableHead>Телефон</TableHead>
                <TableHead>Доп. телефон</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {fc.map((c: any) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.full_name ?? "—"}</TableCell>
                    <TableCell>{isOwner ? (c.phone ?? "—") : maskPhone(c.phone)}</TableCell>
                    <TableCell>{isOwner ? (c.additional_phone ?? "—") : maskPhone(c.additional_phone)}</TableCell>
                  </TableRow>
                ))}
                {fc.length === 0 && <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-8">Ничего не найдено</TableCell></TableRow>}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="bikes">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Модель</TableHead>
                <TableHead>Серийный №</TableHead>
                <TableHead>Цвет</TableHead>
                <TableHead>Статус</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {fb.map((b: any) => (
                  <TableRow key={b.id}>
                    <TableCell className="font-medium">{b.model}</TableCell>
                    <TableCell>{b.serial_number ?? "—"}</TableCell>
                    <TableCell>{b.color ?? "—"}</TableCell>
                    <TableCell><Badge variant="outline">{bikeStatusLabel[b.status] ?? b.status}</Badge></TableCell>
                  </TableRow>
                ))}
                {fb.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground py-8">Ничего не найдено</TableCell></TableRow>}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="products">
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Название</TableHead>
                <TableHead>Артикул</TableHead>
                <TableHead className="text-right">Цена</TableHead>
                <TableHead className="text-right">Остаток</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {fp.map((p: any) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">{p.name}</TableCell>
                    <TableCell className="text-muted-foreground">{p.sku ?? "—"}</TableCell>
                    <TableCell className="text-right">{fmtMoney(p.price)}</TableCell>
                    <TableCell className="text-right">{p.stock}</TableCell>
                  </TableRow>
                ))}
                {fp.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground py-8">Ничего не найдено</TableCell></TableRow>}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
