import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Subscribes to changes on key tables and invalidates affected queries
 * across all roles so that everyone sees up-to-date data instantly.
 */
export function useRealtimeSync() {
  const qc = useQueryClient();

  useEffect(() => {
    const invalidate = (keys: string[]) =>
      keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

    const channel = supabase
      .channel("global-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "rentals" }, () => {
        invalidate([
          "rentals", "my-rentals", "bikes", "bikes-available", "bikes-available-public",
          "dashboard-stats", "report",
        ]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "bikes" }, () => {
        invalidate([
          "bikes", "bikes-available", "bikes-available-public", "rentals",
          "dashboard-stats", "catalog-bikes",
        ]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "products" }, () => {
        invalidate(["products", "shop", "catalog-products", "dashboard-stats", "report"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "product_sales" }, () => {
        invalidate(["sales", "products", "shop", "dashboard-stats", "report"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "repairs" }, () => {
        invalidate(["repairs", "dashboard-stats", "report"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => {
        invalidate(["profiles", "clients", "team", "user-profile"]);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc]);
}
