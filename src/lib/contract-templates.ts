// Шаблоны договоров для каждого пункта проката.
// Позволяют менять данные арендодателя и текст пунктов договора/акта отдельно по точкам.
import { supabase } from "@/integrations/supabase/client";
import { FALLBACK_CITY } from "@/lib/contract-city";
import type { DocumentOverrides, ExtraBlock, Lessor } from "@/lib/contract-pdf";

export type ContractTemplate = {
  location_id: string;
  lessor: Partial<Lessor> | null;
  contract_overrides: Record<string, string> | null;
  handover_overrides: Record<string, string> | null;
  extra_contract: ExtraBlock[] | null;
  extra_handover: ExtraBlock[] | null;
  intro_contract: string | null;
  intro_handover: string | null;
  return_overrides?: Record<string, string> | null;
};

const isFilledLessor = (l: any): l is Lessor =>
  !!l && typeof l === "object" && Object.keys(l).length > 0 && !!l.name;

/** Загружает шаблон договора для пункта (или null, если он не настроен). */
export async function fetchContractTemplate(locationId?: string | null): Promise<ContractTemplate | null> {
  if (!locationId) return null;
  const { data } = await (supabase.from("contract_templates" as any) as any)
    .select("*")
    .eq("location_id", locationId)
    .maybeSingle();
  return (data ?? null) as ContractTemplate | null;
}

/** Превращает шаблон пункта в набор правок документов. */
export function templateToOverrides(tpl: ContractTemplate | null): Partial<DocumentOverrides> {
  if (!tpl) return {};
  const out: Partial<DocumentOverrides> = {};
  if (isFilledLessor(tpl.lessor)) out.lessor = tpl.lessor as Lessor;
  if (tpl.contract_overrides && Object.keys(tpl.contract_overrides).length > 0) out.contract = tpl.contract_overrides;
  if (tpl.handover_overrides && Object.keys(tpl.handover_overrides).length > 0) out.handover = tpl.handover_overrides;
  if (Array.isArray(tpl.extra_contract) && tpl.extra_contract.length > 0) out.extraContract = tpl.extra_contract;
  if (Array.isArray(tpl.extra_handover) && tpl.extra_handover.length > 0) out.extraHandover = tpl.extra_handover;
  if (tpl.intro_contract) out.introContract = tpl.intro_contract;
  if (tpl.intro_handover) out.introHandover = tpl.intro_handover;
  if (tpl.return_overrides && Object.keys(tpl.return_overrides).length > 0) out.returnAct = tpl.return_overrides;
  return out;
}

/** Правки документов для пункта — удобный хелпер для генерации PDF. */
export async function overridesForLocation(locationId?: string | null): Promise<Partial<DocumentOverrides>> {
  try {
    return templateToOverrides(await fetchContractTemplate(locationId));
  } catch {
    return {};
  }
}

/** Название города по его id — для строки «г. ...» в шапке договора. */
export async function cityNameById(cityId?: string | null): Promise<string> {
  if (!cityId) return FALLBACK_CITY;
  try {
    const { data } = await (supabase.from("cities" as any) as any)
      .select("name")
      .eq("id", cityId)
      .maybeSingle();
    return (data as any)?.name || FALLBACK_CITY;
  } catch {
    return FALLBACK_CITY;
  }
}

/** Название города пункта проката — для строки «г. ...» в шапке договора. */
export async function cityNameForLocation(locationId?: string | null): Promise<string> {
  if (!locationId) return FALLBACK_CITY;
  try {
    const { data } = await (supabase.from("locations" as any) as any)
      .select("city_id")
      .eq("id", locationId)
      .maybeSingle();
    return await cityNameById((data as any)?.city_id);
  } catch {
    return FALLBACK_CITY;
  }
}
