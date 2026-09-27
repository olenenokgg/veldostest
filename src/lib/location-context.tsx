import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./auth";

export type City = { id: string; name: string };
export type Loc = { id: string; city_id: string; name: string; address: string | null };

interface LocationCtx {
  cities: City[];
  locations: Loc[];                // только доступные текущему пользователю
  cityId: string | null;
  locationId: string | null;
  setCity: (id: string | null) => void;
  setLocation: (id: string | null) => void;
  loading: boolean;
}

const Ctx = createContext<LocationCtx | undefined>(undefined);

const ls = {
  get: (k: string) => (typeof window === "undefined" ? null : window.localStorage.getItem(k)),
  set: (k: string, v: string) => { if (typeof window !== "undefined") window.localStorage.setItem(k, v); },
  remove: (k: string) => { if (typeof window !== "undefined") window.localStorage.removeItem(k); },
};

export function LocationProvider({ children }: { children: ReactNode }) {
  const { user, isOwner, isBoss, loading: authLoading } = useAuth();
  const [cityId, setCityIdState] = useState<string | null>(() => ls.get("selectedCityId"));
  const [locationId, setLocationIdState] = useState<string | null>(() => ls.get("selectedLocationId"));

  const setCity = (id: string | null) => {
    setCityIdState(id);
    if (id) ls.set("selectedCityId", id); else ls.remove("selectedCityId");
    setLocationIdState(null);
    ls.remove("selectedLocationId");
  };
  const setLocation = (id: string | null) => {
    setLocationIdState(id);
    if (id) ls.set("selectedLocationId", id); else ls.remove("selectedLocationId");
  };

  const { data: cities = [], isLoading: cLoad } = useQuery({
    queryKey: ["cities"],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("cities" as any).select("*").order("name");
      if (error) throw error; return (data ?? []) as unknown as City[];
    },
  });

  const { data: allLocations = [], isLoading: lLoad } = useQuery({
    queryKey: ["locations"],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("locations" as any).select("*").order("name");
      if (error) throw error; return (data ?? []) as unknown as Loc[];
    },
  });

  const { data: myLocations = [] } = useQuery({
    queryKey: ["my-locations", user?.id],
    enabled: !!user && !isBoss,
    queryFn: async () => {
      const { data, error } = await supabase.from("user_locations" as any).select("location_id").eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []).map((r: any) => r.location_id as string);
    },
  });

  const visibleLocations = useMemo<Loc[]>(() => {
    if (isBoss) return allLocations;
    if (isOwner) return allLocations.filter((l) => myLocations.includes(l.id));
    // если пунктам сотрудник ещё не назначен — показываем все, иначе он не может работать
    if (myLocations.length === 0) return allLocations;
    return allLocations.filter((l) => myLocations.includes(l.id));
  }, [isBoss, isOwner, allLocations, myLocations]);

  const visibleCities = useMemo<City[]>(() => {
    if (isBoss) return cities;
    const ids = new Set(visibleLocations.map((l) => l.city_id));
    return cities.filter((c) => ids.has(c.id));
  }, [isBoss, cities, visibleLocations]);

  // Auto-select if invalid / nothing
  useEffect(() => {
    if (authLoading || cLoad || lLoad) return;
    if (!cityId || !visibleCities.find((c) => c.id === cityId)) {
      setCityIdState(visibleCities[0]?.id ?? null);
      if (visibleCities[0]) ls.set("selectedCityId", visibleCities[0].id);
      return;
    }
    const cityLocs = visibleLocations.filter((l) => l.city_id === cityId);
    if (!locationId || !cityLocs.find((l) => l.id === locationId)) {
      setLocationIdState(cityLocs[0]?.id ?? null);
      if (cityLocs[0]) ls.set("selectedLocationId", cityLocs[0].id);
      else ls.remove("selectedLocationId");
    }
  }, [authLoading, cLoad, lLoad, visibleCities, visibleLocations, cityId, locationId]);

  return (
    <Ctx.Provider value={{
      cities: visibleCities,
      locations: visibleLocations,
      cityId, locationId, setCity, setLocation,
      loading: authLoading || cLoad || lLoad,
    }}>{children}</Ctx.Provider>
  );
}

export function useLocationCtx() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLocationCtx must be used within LocationProvider");
  return v;
}
