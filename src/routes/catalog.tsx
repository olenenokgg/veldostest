import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ClientShell } from "@/components/client-shell";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Bike, Package } from "lucide-react";
import { fmtMoney } from "@/lib/format";
import { useClientCity } from "@/lib/client-city";

export const Route = createFileRoute("/catalog")({ component: () => <ClientShell><CatalogPage /></ClientShell> });

function CatalogPage() {
  const { cityLocationIds, cities, cityId } = useClientCity();
  const cityName = cities.find((c) => c.id === cityId)?.name;
  const ids = cityLocationIds.length ? cityLocationIds : ["00000000-0000-0000-0000-000000000000"];

  const { data: bikes } = useQuery({
    queryKey: ["catalog-bikes", ids.join(",")],
    enabled: !!cityId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_available_bikes", { _location_ids: ids });
      if (error) throw error;
      return (data ?? []).slice().sort((a: any, b: any) => String(a.model).localeCompare(String(b.model)));
    },
  });
  const { data: products } = useQuery({
    queryKey: ["catalog-products", ids.join(",")],
    enabled: !!cityId,
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("*").is("deleted_at", null).in("location_id", ids).order("name");
      if (error) throw error; return data;
    },
  });

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-3xl font-bold">Каталог</h1>
        <p className="text-muted-foreground mt-1">Услуги аренды и товары{cityName ? ` · ${cityName}` : ""}</p>
      </div>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold flex items-center gap-2"><Bike className="h-5 w-5 text-primary" /> Услуги аренды</h2>
          <Button asChild size="sm"><Link to="/book">Забронировать</Link></Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(bikes ?? []).map((b: any) => (
            <Card key={b.id}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">{b.model}</CardTitle>
                  <Badge variant={b.status === "available" ? "secondary" : "outline"}>
                    {b.status === "available" ? "Доступен" : "Занят"}
                  </Badge>
                </div>
                <CardDescription>{b.serial_number ?? ""}</CardDescription>
              </CardHeader>
              <CardContent className="text-sm space-y-1 text-muted-foreground">
                <div className="flex justify-between"><span>1 неделя</span><span className="text-foreground">{fmtMoney(b.price_week_1)}</span></div>
                <div className="flex justify-between"><span>2 недели</span><span className="text-foreground">{fmtMoney(b.price_week_2)}</span></div>
                <div className="flex justify-between"><span>1 месяц</span><span className="text-foreground">{fmtMoney(b.price_month_1)}</span></div>
              </CardContent>
            </Card>
          ))}
          {(bikes ?? []).length === 0 && <p className="text-muted-foreground col-span-full">Велосипеды появятся скоро.</p>}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold flex items-center gap-2"><Package className="h-5 w-5 text-primary" /> Товары</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(products ?? []).map((p: any) => (
            <Card key={p.id}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">{p.name}</CardTitle>
                  <Badge variant={p.stock <= 1 ? "destructive" : p.stock < 5 ? "outline" : "secondary"} className={p.stock > 1 && p.stock < 5 ? "border-orange-500 text-orange-700 dark:text-orange-300" : ""}>
                    {p.stock === 0 ? "Нет в наличии" : `${p.stock} шт.`}
                  </Badge>
                </div>
                {p.sku && <CardDescription>Артикул: {p.sku}</CardDescription>}
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{fmtMoney(p.price)}</div>
                <p className="text-xs text-muted-foreground mt-2">Покупка в нашем магазине офлайн.</p>
              </CardContent>
            </Card>
          ))}
          {(products ?? []).length === 0 && <p className="text-muted-foreground col-span-full">Товары появятся скоро.</p>}
        </div>
      </section>
    </div>
  );
}
