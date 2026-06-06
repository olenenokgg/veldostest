import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

type City = { id: string; name: string };
type Loc = { id: string; city_id: string; name: string; address: string | null };

interface Ctx {
  cities: City[];
  locations: Loc[];
  cityId: string | null;
  setCityId: (id: string | null) => void;
  cityLocationIds: string[];
}

const C = createContext<Ctx | undefined>(undefined);

export function ClientCityProvider({ children }: { children: ReactNode }) {
  // SSR-safe: localStorage is not available on the server. Initialize to null
  // and hydrate from storage in an effect.
  const [cityId, setCityIdState] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem("clientCityId");
    if (stored) setCityIdState(stored);
  }, []);

  const setCityId = (id: string | null) => {
    setCityIdState(id);
    if (typeof window === "undefined") return;
    if (id) window.localStorage.setItem("clientCityId", id);
    else window.localStorage.removeItem("clientCityId");
  };

  const { data: cities = [] } = useQuery({
    queryKey: ["public-cities"],
    queryFn: async () => {
      const { data, error } = await supabase.from("cities" as any).select("*").order("name");
      if (error) throw error; return (data ?? []) as unknown as City[];
    },
  });

  const { data: locations = [] } = useQuery({
    queryKey: ["public-locations"],
    queryFn: async () => {
      const { data, error } = await supabase.from("locations" as any).select("*").order("name");
      if (error) throw error; return (data ?? []) as unknown as Loc[];
    },
  });

  useEffect(() => {
    if (!cities.length) return;
    if (!cityId || !cities.find((c) => c.id === cityId)) {
      setCityId(cities[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cities]);

  const cityLocationIds = useMemo(
    () => locations.filter((l) => l.city_id === cityId).map((l) => l.id),
    [locations, cityId]
  );

  return (
    <C.Provider value={{ cities, locations, cityId, setCityId, cityLocationIds }}>
      {children}
    </C.Provider>
  );
}

export function useClientCity() {
  const v = useContext(C);
  if (!v) throw new Error("useClientCity must be used within ClientCityProvider");
  return v;
}
