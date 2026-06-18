import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Upload, X, ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { enforceRateLimit } from "@/lib/rate-limit.functions";
import {
  ALLOWED_IMAGE_MIME,
  MAX_IMAGE_BYTES,
  getExtension,
  validateFile,
} from "@/lib/upload-validation";

export function MultiImageUpload({
  value,
  onChange,
  folder = "misc",
  max = 10,
}: {
  value: string[];
  onChange: (urls: string[]) => void;
  folder?: string;
  max?: number;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const checkLimit = useServerFn(enforceRateLimit);

  const upload = async (files: File[]) => {
    if (!files.length) return;
    if (value.length + files.length > max) {
      toast.error(`Можно загрузить не более ${max} фото`);
      return;
    }
    setBusy(true);
    const added: string[] = [];
    try {
      for (const file of files) {
        const check = validateFile(file, {
          allowedMime: ALLOWED_IMAGE_MIME,
          maxBytes: MAX_IMAGE_BYTES,
        });
        if (!check.ok) {
          toast.error(`${file.name}: ${check.reason}`);
          continue;
        }
        try {
          await checkLimit({ data: { action: "upload.image" } });
        } catch {
          toast.error("Слишком много загрузок. Попробуйте позже.");
          break;
        }
        const ext = getExtension(file.name) || "jpg";
        const path = `${folder}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage
          .from("product-images")
          .upload(path, file, { upsert: false, contentType: file.type });
        if (error) {
          toast.error(`${file.name}: не удалось загрузить`);
          continue;
        }
        const { data } = supabase.storage.from("product-images").getPublicUrl(path);
        added.push(data.publicUrl);
      }
      if (added.length) {
        onChange([...value, ...added]);
        toast.success(`Загружено: ${added.length}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = (url: string) => onChange(value.filter((u) => u !== url));

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) upload(files);
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap gap-2">
        {value.map((url) => (
          <div key={url} className="relative">
            <img src={url} alt="" className="h-20 w-20 rounded-md object-cover border" />
            <button
              type="button"
              onClick={() => remove(url)}
              className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-1"
              aria-label="Удалить"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
        {value.length === 0 && (
          <div className="h-20 w-20 rounded-md border border-dashed flex items-center justify-center text-muted-foreground">
            <ImageIcon className="h-6 w-6" />
          </div>
        )}
      </div>
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
        <Upload className="h-4 w-4 mr-1" /> {busy ? "Загрузка..." : "Добавить фото"}
      </Button>
      <p className="text-xs text-muted-foreground">До {max} фото. Можно выбрать несколько за раз.</p>
    </div>
  );
}
