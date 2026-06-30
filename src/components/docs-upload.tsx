import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Upload, X, FileText } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { enforceRateLimit } from "@/lib/rate-limit.functions";
import {
  ALLOWED_DOC_MIME,
  MAX_DOC_BYTES,
  getExtension,
  validateFile,
} from "@/lib/upload-validation";

export type DocItem = { name: string; path: string; url?: string };

export function DocsUpload({
  value,
  onChange,
  bucket = "rental-docs",
  folder = "misc",
}: {
  value: DocItem[];
  onChange: (v: DocItem[]) => void;
  bucket?: string;
  folder?: string;
}) {
  const [busy, setBusy] = useState(false);
  const checkLimit = useServerFn(enforceRateLimit);

  const buildStoragePath = (file: File) => {
    const ext = getExtension(file.name) || "bin";
    const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, "").replace(/^\/+|\/+$/g, "") || "misc";
    const uniqueId = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    return `${safeFolder}/${uniqueId}.${ext}`;
  };

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setBusy(true);
    try {
      const uploaded: DocItem[] = [];
      for (const file of files) {
        const check = validateFile(file, {
          allowedMime: ALLOWED_DOC_MIME,
          maxBytes: MAX_DOC_BYTES,
        });
        if (!check.ok) {
          toast.error(`${file.name}: ${check.reason}`);
          continue;
        }
        try {
          await checkLimit({ data: { action: "upload.docs" } });
        } catch {
          toast.error("Слишком много загрузок. Попробуйте позже.");
          break;
        }
        const path = buildStoragePath(file);
        const { error } = await supabase.storage.from(bucket).upload(path, file, {
          cacheControl: "3600",
          upsert: false,
          contentType: file.type,
        });
        if (error) {
          // Generic message — do not expose provider error text.
          toast.error(`${file.name}: не удалось загрузить`);
          continue;
        }
        uploaded.push({ name: file.name, path });
      }
      if (uploaded.length) {
        onChange([...value, ...uploaded]);
        toast.success(`Загружено: ${uploaded.length}`);
      }
    } catch {
      toast.error("Не удалось загрузить файл");
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  };

  const remove = async (item: DocItem) => {
    await supabase.storage.from(bucket).remove([item.path]);
    onChange(value.filter((d) => d.path !== item.path));
  };

  const openDoc = async (item: DocItem) => {
    const { data } = await supabase.storage.from(bucket).createSignedUrl(item.path, 60 * 5);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank");
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {value.map((d) => (
          <div key={d.path} className="flex items-center gap-1 bg-muted rounded px-2 py-1 text-xs">
            <button type="button" onClick={() => openDoc(d)} className="flex items-center gap-1 hover:underline">
              <FileText className="h-3 w-3" /> {d.name}
            </button>
            <button type="button" onClick={() => remove(d)} className="text-destructive">
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
      <label className="inline-block">
        <input type="file" multiple className="hidden" onChange={upload} accept="image/*,.pdf,video/*" />
        <Button type="button" size="sm" variant="outline" disabled={busy} asChild>
          <span><Upload className="h-3.5 w-3.5 mr-1" /> {busy ? "Загрузка..." : "Загрузить файлы/видео"}</span>
        </Button>
      </label>
    </div>
  );
}
