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

export function ImageUpload({
  value,
  onChange,
  folder = "misc",
}: {
  value: string | null | undefined;
  onChange: (url: string | null) => void;
  folder?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const checkLimit = useServerFn(enforceRateLimit);

  const upload = async (file: File) => {
    const check = validateFile(file, {
      allowedMime: ALLOWED_IMAGE_MIME,
      maxBytes: MAX_IMAGE_BYTES,
    });
    if (!check.ok) {
      toast.error(check.reason);
      return;
    }
    setBusy(true);
    try {
      try {
        await checkLimit({ data: { action: "upload.image" } });
      } catch {
        toast.error("Слишком много загрузок. Попробуйте позже.");
        return;
      }
      const ext = getExtension(file.name) || "jpg";
      const path = `${folder}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage
        .from("product-images")
        .upload(path, file, { upsert: false, contentType: file.type });
      if (error) throw error;
      const { data } = supabase.storage.from("product-images").getPublicUrl(path);
      onChange(data.publicUrl);
      toast.success("Фото загружено");
    } catch {
      // Do not leak storage/provider error details to the UI.
      toast.error("Не удалось загрузить");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = "";
        }}
      />
      {value ? (
        <div className="relative inline-block">
          <img src={value} alt="" className="h-32 w-32 rounded-md object-cover border" />
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-1"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ) : (
        <div className="h-32 w-32 rounded-md border border-dashed flex items-center justify-center text-muted-foreground">
          <ImageIcon className="h-8 w-8" />
        </div>
      )}
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
        <Upload className="h-4 w-4 mr-1" /> {busy ? "Загрузка..." : value ? "Заменить" : "Загрузить фото"}
      </Button>
    </div>
  );
}
