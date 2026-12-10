import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canExportCustomer } from "./customer-export";

export const getCustomerExport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ customerId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const roles = await sb.from("user_roles").select("role").eq("user_id", context.userId);
    if (roles.error || !canExportCustomer((roles.data ?? []).map((r) => r.role))) throw new Error("Нет доступа к выгрузке клиента");
    const boss = (roles.data ?? []).some((r) => r.role === "boss");
    const memberships = await sb.from("user_locations").select("location_id").eq("user_id", context.userId);
    if (memberships.error) throw new Error("Не удалось проверить доступ к точкам");
    const locationIds = (memberships.data ?? []).map((r) => r.location_id);
    const locations = await sb.from("locations").select("id,city_id");
    if (locations.error) throw new Error("Не удалось загрузить точки");
    const allowedLocations = (locations.data ?? []).filter((l) => boss || locationIds.includes(l.id));
    const customer = await sb.from("customers").select("*").eq("id", data.customerId).maybeSingle();
    if (customer.error || !customer.data || !allowedLocations.some((l) => l.city_id === customer.data?.city_id)) throw new Error("Клиент недоступен в ваших точках");
    const ids = allowedLocations.map((l) => l.id);
    // Read every page: a long history must not silently stop at the API row limit.
    const all = async (query: any): Promise<any[]> => {
      const result: any[] = [];
      for (let offset = 0; ; offset += 500) {
        const page = await query.range(offset, offset + 499);
        if (page.error) throw new Error("Не удалось загрузить полную историю клиента");
        result.push(...(page.data ?? []));
        if ((page.data ?? []).length < 500) return result;
      }
    };
    const [rentals, repairs] = await Promise.all([
      all(sb.from("rentals").select("*,bike:bikes!inner(id,model,serial_number,location_id)").eq("customer_id", data.customerId).in("bikes.location_id", ids).order("created_at").order("id")),
      all(sb.from("repairs").select("*").eq("customer_id", data.customerId).in("location_id", ids).order("created_at").order("id")),
    ]);
    const rentalIds = rentals.map((r) => r.id);
    const extensions: any[] = [];
    const swaps: any[] = [];
    for (let i = 0; i < rentalIds.length; i += 100) {
      const batch = rentalIds.slice(i, i + 100);
      const [e, s] = await Promise.all([
        all(sb.from("rental_extensions").select("*").in("rental_id", batch).order("created_at").order("id")),
        all(sb.from("bike_swaps").select("*").in("rental_id", batch).order("created_at").order("id")),
      ]);
      extensions.push(...e); swaps.push(...s);
    }
    const bikeIds = [...new Set<string>(swaps.flatMap((s) => [s.from_bike_id, s.to_bike_id]).filter(Boolean))];
    const bikes: any[] = [];
    for (let i = 0; i < bikeIds.length; i += 100) bikes.push(...await all(sb.from("bikes").select("id,model,serial_number").in("id", bikeIds.slice(i, i + 100)).in("location_id", ids).order("id")));
    return { customer: customer.data, rentals, repairs, extensions, swaps, bikes };
  });