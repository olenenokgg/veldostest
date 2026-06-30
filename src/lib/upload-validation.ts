// Client-side upload guards. Server-side enforcement also happens at the
// storage bucket level (file_size_limit + allowed_mime_types) and via RLS
// on storage.objects — these checks just fail fast with a friendly message
// before bytes hit the network. Never trust them as the only defense.

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_DOC_BYTES = 200 * 1024 * 1024; // 200 MB (для видео-вложений к договору)

export const ALLOWED_IMAGE_MIME = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export const ALLOWED_DOC_MIME = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-matroska",
  "video/3gpp",
]);

// Always-blocked extensions regardless of declared MIME. Defense against a
// browser/OS that picks the wrong content-type for the file the user chose.
const DANGEROUS_EXT = new Set<string>([
  "exe", "bat", "cmd", "com", "msi", "scr", "ps1", "psm1", "sh", "bash",
  "zsh", "vbs", "vbe", "js", "mjs", "cjs", "jse", "jar", "war", "ear",
  "py", "pyc", "rb", "pl", "php", "phtml", "phar", "asp", "aspx", "jsp",
  "html", "htm", "svg", "xhtml", "xml", "dll", "so", "dylib", "lnk",
  "app", "apk", "ipa", "deb", "rpm", "pkg", "dmg",
]);

export function getExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  if (idx < 0) return "";
  return name.slice(idx + 1).toLowerCase().replace(/[^a-z0-9]/g, "");
}

export type ValidationResult = { ok: true } | { ok: false; reason: string };

export function validateFile(
  file: File,
  opts: { allowedMime: Set<string>; maxBytes: number },
): ValidationResult {
  if (!file || file.size === 0) {
    return { ok: false, reason: "Файл пустой" };
  }
  if (file.size > opts.maxBytes) {
    const mb = Math.round(opts.maxBytes / (1024 * 1024));
    return { ok: false, reason: `Файл больше ${mb} МБ` };
  }
  const ext = getExtension(file.name);
  if (DANGEROUS_EXT.has(ext)) {
    return { ok: false, reason: "Этот тип файла запрещён" };
  }
  const mime = (file.type || "").toLowerCase();
  if (!mime || !opts.allowedMime.has(mime)) {
    return { ok: false, reason: "Недопустимый тип файла" };
  }
  return { ok: true };
}
