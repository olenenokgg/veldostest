import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileSignature, Plus, Trash2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useLocationCtx } from "@/lib/location-context";

export const Route = createFileRoute("/contract-templates")({
  head: () => ({
    meta: [
      { title: "Шаблоны договоров — Велдос" },
      { name: "description", content: "Редактирование данных арендодателя и пунктов договора для каждого пункта проката." },
      { property: "og:title", content: "Шаблоны договоров — Велдос" },
      { property: "og:description", content: "Свой договор для каждого пункта проката: арендодатель, пункты, дополнения." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AppShell>
      <ContractTemplatesPage />
    </AppShell>
  ),
});

type Block = { id: string; type: "h" | "p" | "ul"; text: string };
type LessorForm = { name: string; address: string; phone: string; email: string; signLabel: string };

function ContractTemplatesPage() {
  const qc = useQueryClient();
  const { isOwner, user } = useAuth();
  // Раздел доступен только главному владельцу
  const allowed = (user?.email ?? "").toLowerCase() === "divanenkogm@gmail.com";
  const { locations, cityId, locationId } = useLocationCtx();
  const cityLocs = useMemo(
    () => (cityId ? locations.filter((l) => l.city_id === cityId) : locations),
    [locations, cityId],
  );

  const [target, setTarget] = useState<string>(locationId ?? "");
  const [defaults, setDefaults] = useState<{
    lessor: LessorForm;
    contract: Block[];
    handover: Block[];
    introContract: string;
    introHandover: string;
    returnAct: Block[];
  } | null>(null);

  const [lessor, setLessor] = useState<LessorForm>({ name: "", address: "", phone: "", email: "", signLabel: "" });
  const [introContract, setIntroContract] = useState("");
  const [introHandover, setIntroHandover] = useState("");
  const [contractOv, setContractOv] = useState<Record<string, string>>({});
  const [handoverOv, setHandoverOv] = useState<Record<string, string>>({});
  const [returnOv, setReturnOv] = useState<Record<string, string>>({});
  const [extraContract, setExtraContract] = useState<Block[]>([]);
  const [extraHandover, setExtraHandover] = useState<Block[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!target && locationId) setTarget(locationId);
  }, [locationId, target]);

  // Загружаем дефолтный текст документов и сохранённый шаблон пункта
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const mod = await import("@/lib/contract-pdf");
      const base = {
        lessor: { ...mod.DEFAULT_LESSOR } as LessorForm,
        contract: mod.DEFAULT_CONTRACT_BLOCKS as Block[],
        handover: mod.DEFAULT_HANDOVER_BLOCKS as Block[],
        introContract: mod.DEFAULT_CONTRACT_INTRO,
        introHandover: mod.DEFAULT_HANDOVER_INTRO,
        returnAct: mod.DEFAULT_RETURN_BLOCKS as Block[],
      };
      if (cancelled) return;
      setDefaults(base);

      let tpl: any = null;
      if (target) {
        const { data } = await (supabase.from("contract_templates" as any) as any)
          .select("*")
          .eq("location_id", target)
          .maybeSingle();
        tpl = data;
      }
      if (cancelled) return;
      const l = tpl?.lessor && Object.keys(tpl.lessor).length > 0 ? tpl.lessor : base.lessor;
      setLessor({
        name: l.name ?? "",
        address: l.address ?? "",
        phone: l.phone ?? "",
        email: l.email ?? "",
        signLabel: l.signLabel ?? "",
      });
      setIntroContract(tpl?.intro_contract ?? base.introContract);
      setIntroHandover(tpl?.intro_handover ?? base.introHandover);
      setContractOv(tpl?.contract_overrides ?? {});
      setHandoverOv(tpl?.handover_overrides ?? {});
      setReturnOv(tpl?.return_overrides ?? {});
      setExtraContract(Array.isArray(tpl?.extra_contract) ? tpl.extra_contract : []);
      setExtraHandover(Array.isArray(tpl?.extra_handover) ? tpl.extra_handover : []);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [target]);

  const save = async () => {
    if (!target) {
      toast.error("Выберите пункт проката");
      return;
    }
    setBusy(true);
    try {
      const payload: any = {
        location_id: target,
        lessor,
        contract_overrides: contractOv,
        handover_overrides: handoverOv,
        return_overrides: returnOv,
        extra_contract: extraContract,
        extra_handover: extraHandover,
        intro_contract: introContract || null,
        intro_handover: introHandover || null,
      };
      const { error } = await (supabase.from("contract_templates" as any) as any).upsert(payload, {
        onConflict: "location_id",
      });
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ["contract-templates"] });
      toast.success("Шаблон договора сохранён");
    } catch (e: any) {
      toast.error(e.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const resetAll = async () => {
    if (!target) return;
    if (!window.confirm("Вернуть для этого пункта стандартный договор?")) return;
    setBusy(true);
    try {
      const { error } = await (supabase.from("contract_templates" as any) as any)
        .delete()
        .eq("location_id", target);
      if (error) throw error;
      toast.success("Возвращён стандартный договор");
      // перезагрузим форму
      setTarget((t) => t);
      if (defaults) {
        setLessor(defaults.lessor);
        setIntroContract(defaults.introContract);
        setIntroHandover(defaults.introHandover);
        setContractOv({});
        setHandoverOv({});
        setReturnOv({});
        setExtraContract([]);
        setExtraHandover([]);
      }
    } catch (e: any) {
      toast.error(e.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!isOwner || !allowed) {
    return <div className="p-6 text-muted-foreground">Раздел доступен только владельцу.</div>;
  }

  const blockEditor = (
    blocks: Block[],
    ov: Record<string, string>,
    setOv: (v: Record<string, string>) => void,
  ) => (
    <div className="space-y-3">
      {blocks.map((b) => {
        const changed = ov[b.id] !== undefined && ov[b.id] !== b.text;
        return (
          <div key={b.id} className="space-y-1">
            <div className="flex items-center justify-between">
              <Label className="text-xs text-muted-foreground">
                {b.type === "h" ? "Заголовок" : "Пункт"} · {b.id}
                {changed && <span className="ml-2 text-primary">изменён</span>}
              </Label>
              {changed && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const next = { ...ov };
                    delete next[b.id];
                    setOv(next);
                  }}
                >
                  <RotateCcw className="h-3 w-3 mr-1" /> Вернуть
                </Button>
              )}
            </div>
            <Textarea
              rows={b.type === "h" ? 1 : 3}
              value={ov[b.id] ?? b.text}
              onChange={(e) => setOv({ ...ov, [b.id]: e.target.value })}
            />
          </div>
        );
      })}
    </div>
  );

  const extraEditor = (list: Block[], setList: (v: Block[]) => void) => (
    <div className="space-y-3">
      {list.map((b, i) => (
        <div key={b.id} className="space-y-1 rounded-md border p-3">
          <div className="flex items-center gap-2">
            <Select
              value={b.type}
              onValueChange={(v) => setList(list.map((x, j) => (j === i ? { ...x, type: v as Block["type"] } : x)))}
            >
              <SelectTrigger className="h-8 w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="p">Пункт</SelectItem>
                <SelectItem value="h">Заголовок раздела</SelectItem>
                <SelectItem value="ul">Список (строки)</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setList(list.filter((_, j) => j !== i))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          <Textarea
            rows={3}
            value={b.text}
            onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
            placeholder="Текст пункта"
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setList([...list, { id: `extra-${Date.now()}`, type: "p", text: "" }])}
      >
        <Plus className="h-4 w-4 mr-1" /> Добавить пункт
      </Button>
    </div>
  );

  return (
    <div className="p-6 space-y-6 max-w-4xl">
      <div className="flex items-center gap-2">
        <FileSignature className="h-5 w-5 text-primary" />
        <h1 className="text-2xl font-semibold">Шаблоны договоров</h1>
      </div>
      <p className="text-sm text-muted-foreground">
        Для каждого пункта проката можно задать свои данные арендодателя, изменить текст пунктов и добавить новые.
        Пункты без изменений печатаются как обычно.
      </p>

      <Card>
        <CardContent className="pt-6 flex flex-wrap items-center gap-3">
          <Label className="text-sm">Пункт проката</Label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger className="h-9 w-64">
              <SelectValue placeholder="Выберите пункт" />
            </SelectTrigger>
            <SelectContent>
              {cityLocs.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  {l.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" onClick={resetAll} disabled={busy || !target}>
              Сбросить к стандартному
            </Button>
            <Button onClick={save} disabled={busy || !target}>
              Сохранить
            </Button>
          </div>
        </CardContent>
      </Card>

      {!target ? (
        <div className="text-muted-foreground">Выберите пункт проката, чтобы настроить договор.</div>
      ) : loading || !defaults ? (
        <div className="text-muted-foreground">Загрузка…</div>
      ) : (
        <Tabs defaultValue="lessor">
          <TabsList>
            <TabsTrigger value="lessor">Арендодатель</TabsTrigger>
            <TabsTrigger value="contract">Пункты договора</TabsTrigger>
            <TabsTrigger value="extra">Новые пункты</TabsTrigger>
            <TabsTrigger value="handover">Акт приёма-передачи</TabsTrigger>
            <TabsTrigger value="return">Акт возврата</TabsTrigger>
          </TabsList>

          <TabsContent value="lessor" className="space-y-4 pt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Данные арендодателя</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Наименование (ИП)</Label>
                  <Input value={lessor.name} onChange={(e) => setLessor({ ...lessor, name: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>Адрес</Label>
                  <Input value={lessor.address} onChange={(e) => setLessor({ ...lessor, address: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>Телефон</Label>
                  <Input value={lessor.phone} onChange={(e) => setLessor({ ...lessor, phone: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>Эл. почта</Label>
                  <Input value={lessor.email} onChange={(e) => setLessor({ ...lessor, email: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>Подпись (фамилия И.О.)</Label>
                  <Input value={lessor.signLabel} onChange={(e) => setLessor({ ...lessor, signLabel: e.target.value })} />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Вступительный абзац</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1">
                  <Label>Договор</Label>
                  <Textarea rows={4} value={introContract} onChange={(e) => setIntroContract(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Акт приёма-передачи</Label>
                  <Textarea rows={4} value={introHandover} onChange={(e) => setIntroHandover(e.target.value)} />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="contract" className="pt-4">
            <Card>
              <CardContent className="pt-6">{blockEditor(defaults.contract, contractOv, setContractOv)}</CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="extra" className="pt-4 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Дополнительные пункты договора</CardTitle>
              </CardHeader>
              <CardContent>{extraEditor(extraContract, setExtraContract)}</CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Дополнительные пункты акта</CardTitle>
              </CardHeader>
              <CardContent>{extraEditor(extraHandover, setExtraHandover)}</CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="handover" className="pt-4">
            <Card>
              <CardContent className="pt-6">{blockEditor(defaults.handover, handoverOv, setHandoverOv)}</CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="return" className="pt-4">
            <Card>
              <CardContent className="pt-6 space-y-3">
                <p className="text-xs text-muted-foreground">
                  Подстановки: {"{{contract}}"} — номер договора, {"{{date}}"} — дата договора, {"{{deposit}}"} — возврат залога, {"{{total}}"} — сумма удержаний, {"{{accessories}}"} — принадлежности, {"{{days}}"} — срок оплаты. Пункты «_ok» — без повреждений, «_issues» — с повреждениями.
                </p>
                {blockEditor(defaults.returnAct, returnOv, setReturnOv)}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      <div className="flex justify-end">
        <Button onClick={save} disabled={busy || !target}>
          Сохранить
        </Button>
      </div>
    </div>
  );
}
