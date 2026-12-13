import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

/**
 * Subscribes to changes on key tables and invalidates affected queries
 * across all roles so that everyone sees up-to-date data instantly.
 */
export function useRealtimeSync() {
  const qc = useQueryClient();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading || !user) return;

    const invalidate = (keys: string[]) =>
      [...keys, "shift-today"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

    try {
      const channel = supabase
        .channel("global-sync")
        .on("postgres_changes", { event: "*", schema: "public", table: "rentals" }, () => {
        invalidate([
          "rentals", "my-rentals", "bikes", "bikes-all", "bikes-available", "bikes-available-public",
          "dashboard-stats", "report", "customer-history", "bike-profit",
        ]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "bikes" }, () => {
        invalidate([
          "bikes", "bikes-all", "bikes-available", "bikes-available-public", "rentals",
          "dashboard-stats", "catalog-bikes", "bike-profit",
        ]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "products" }, () => {
        invalidate([
          "products", "products-for-repair", "shop", "catalog-products",
          "dashboard-stats", "report",
        ]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "product_sales" }, () => {
        invalidate(["sales", "products", "shop", "dashboard-stats", "report"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "product_receipts" }, () => {
        invalidate(["product-receipts", "products", "products-receiving", "shop"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "rental_extensions" }, () => {
        invalidate(["rentals", "report"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "expenses" }, () => {
        invalidate(["expenses", "report"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "cash_movements" }, () => {
        invalidate(["cash-moves"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "shift_reports" }, () => {
        invalidate(["shift-reports"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "repairs" }, () => {
        invalidate([
          "repairs", "dashboard-stats", "report", "bike-profit",
          "customer-history", "bikes", "bikes-all", "bikes-available",
        ]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => {
        invalidate(["profiles", "team", "user-profile", "masters-list"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "customers" }, () => {
        invalidate(["customers-list", "customer-history"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "bookings" }, () => {
        invalidate(["bookings-admin", "my-rentals", "bikes", "dashboard-stats"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "user_roles" }, () => {
        invalidate(["team", "masters-list", "user-profile"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "audit_logs" }, () => {
        invalidate(["all-audit", "audit", "user-audit"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "cities" }, () => {
        invalidate(["cities"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "locations" }, () => {
        invalidate(["locations"]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "user_locations" }, () => {
        invalidate(["my-locations", "user-locations"]);
      })
      .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    } catch (error) {
      console.warn("[realtime] subscription unavailable", error);
    }
  }, [qc, loading, user]);
}
