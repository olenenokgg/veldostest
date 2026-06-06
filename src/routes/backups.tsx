import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Download, RefreshCcw, Database, Trash2 } from "lucide-react";
import { createBackupNow } from "@/lib/backups.functions";

export const Route = createFileRoute("/backups")({ component: BackupsPage });

type Item = { name: string; path: string; size?: number; updated_at?: string };

function BackupsPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const runBackupFn = useServerFn(createBackupNow);

  async function loadAll() {
    setLoading(true);
    try {
      const collected: Item[] = [];
      async function walk(prefix: string) {
        const { data, error } = await supabase.storage.from("backups").list(prefix, { limit: 1000, sortBy: { column: "name", order: "desc" } });
        if (error) throw error;
        for (const entry of data ?? []) {
          const full = prefix ? `${prefix}/${entry.name}` : entry.name;
          if ((entry as any).id === null || !entry.metadata) {
            await walk(full);
          } else {
            collected.push({ name: entry.name, path: full, size: (entry.metadata as any)?.size, updated_at: entry.updated_at ?? undefined });
          }
        }
      }
      await walk("");
      collected.sort((a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? ""));
      setItems(collected);
    } catch (e: any) {
      toast.error("Не удалось загрузить список", { description: e?.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadAll(); }, []);

  async function runNow() {
    setRunning(true);
    try {
      const json = await runBackupFn();
      if (!json?.success) throw new Error("backup_failed");
      toast.success("Резервная копия создана", { description: json.path });
      await loadAll();
    } catch (e: any) {
      toast.error("Не удалось создать копию", { description: e?.message });
    } finally {
      setRunning(false);
    }
  }

  async function download(path: string) {
    const { data, error } = await supabase.storage.from("backups").createSignedUrl(path, 300);
    if (error || !data) { toast.error("Не удалось скачать", { description: error?.message }); return; }
    window.open(data.signedUrl, "_blank");
  }

  async function remove(path: string) {
    if (!confirm("Удалить копию?")) return;
    const { error } = await supabase.storage.from("backups").remove([path]);
    if (error) { toast.error("Не удалось удалить", { description: error.message }); return; }
    toast.success("Удалено");
    loadAll();
  }

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><Database className="h-6 w-6" /> Резервные копии</h1>
            <p className="text-sm text-muted-foreground">Excel-выгрузка всей базы (клиенты, аренды, велосипеды, склад, ремонты). Автоматически создаётся каждый час.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={loadAll} disabled={loading}><RefreshCcw className="h-4 w-4 mr-2" />Обновить</Button>
            <Button onClick={runNow} disabled={running}>{running ? "Создание..." : "Создать сейчас"}</Button>
          </div>
        </div>

        <Card>
          <CardHeader><CardTitle>Архивы ({items.length})</CardTitle></CardHeader>
          <CardContent>
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground">Пока нет копий. Нажмите «Создать сейчас» или дождитесь часового запуска.</p>
            ) : (
              <div className="divide-y">
                {items.map((it) => (
                  <div key={it.path} className="flex items-center justify-between py-2 gap-2">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{it.name}</div>
                      <div className="text-xs text-muted-foreground">{it.updated_at ? new Date(it.updated_at).toLocaleString("ru-RU") : ""} · {it.size ? `${Math.round(it.size / 1024)} КБ` : ""}</div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button size="sm" variant="outline" onClick={() => download(it.path)}><Download className="h-4 w-4" /></Button>
                      <Button size="sm" variant="ghost" onClick={() => remove(it.path)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
