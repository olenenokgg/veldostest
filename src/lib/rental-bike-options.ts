import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { RENTAL_BLOCKING_REPAIR_STATUS, repairBlocksRental } from "./rental-availability";

type BikeOption = Pick<Tables<"bikes">, "id" | "model" | "serial_number" | "frame_number" | "motor_number" | "color" | "estimated_value" | "battery_count" | "location_id" | "status" | "price_week_1" | "price_week_2" | "price_month_1">;
type RepairOption = { bike_id: string | null; status: string };
type ReadResult<T> = { data: T[] | null; error: unknown };

// Start both independent reads before awaiting either; never turn a failed read into an empty list.
export async function loadRentalBikeOptions<T extends { id: string; model: string; serial_number: string | null }>(
  readBikes: () => PromiseLike<ReadResult<T>>,
  readRepairs: () => PromiseLike<ReadResult<RepairOption>>,
) {
  const [bikes, repairs] = await Promise.all([readBikes(), readRepairs()]);
  if (bikes.error) throw bikes.error;
  if (repairs.error) throw repairs.error;
  const blocked = new Set((repairs.data ?? []).filter((r) => repairBlocksRental(r.status)).map((r) => r.bike_id));
  return (bikes.data ?? []).filter((b) => !blocked.has(b.id)).sort((a, b) =>
    a.model.localeCompare(b.model, "ru", { numeric: true, sensitivity: "base" }) ||
    String(a.serial_number ?? "").localeCompare(String(b.serial_number ?? ""), "ru", { numeric: true, sensitivity: "base" }),
  );
}

export function rentalBikeOptions(userId: string | undefined, locationIds: readonly string[], ready: boolean) {
  const ids = [...new Set(locationIds)].sort();
  return queryOptions({
    queryKey: ["bikes-available", userId, ids.join(",")],
    enabled: ready && Boolean(userId) && ids.length > 0,
    retry: false,
    queryFn: async ({ signal }): Promise<BikeOption[]> => {
      if (!userId || ids.length === 0) throw new Error("Выберите точку проката");
      const controller = new AbortController();
      const cancel = () => controller.abort();
      signal.addEventListener("abort", cancel, { once: true });
      if (signal.aborted) cancel();
      const timeout = setTimeout(cancel, 10_000);
      try {
        return await loadRentalBikeOptions(
          () => supabase.from("bikes")
            .select("id,model,serial_number,frame_number,motor_number,color,estimated_value,battery_count,location_id,status,price_week_1,price_week_2,price_month_1")
            .eq("status", "available").in("location_id", ids).abortSignal(controller.signal),
          () => supabase.from("repairs").select("bike_id,status")
            .not("bike_id", "is", null).eq("status", RENTAL_BLOCKING_REPAIR_STATUS)
            // Retain legacy repairs without a location while avoiding reads across every point.
            .or(`location_id.in.(${ids.join(",")}),location_id.is.null`).abortSignal(controller.signal),
        );
      } finally {
        clearTimeout(timeout);
        signal.removeEventListener("abort", cancel);
      }
    },
  });
}