/** Numbers and key names as the app's language and the device write them. */

function numberFormat(locale: string, options?: Intl.NumberFormatOptions): Intl.NumberFormat {
  try {
    return new Intl.NumberFormat(locale, options);
  } catch {
    return new Intl.NumberFormat("en", options);
  }
}

/** A count with the app language's digit grouping ("16.000" in German), not the device's. */
export function formatCount(n: number, locale: string): string {
  return numberFormat(locale).format(n);
}

/** How a "52 / 16,000" character count reads: a warning past 90% of the limit, over past the limit itself. */
export function countTone(length: number, limit: number): "plain" | "near" | "over" {
  if (length > limit) return "over";
  return length > limit * 0.9 ? "near" : "plain";
}

/** A cost in US dollars written the app language's way; a cost nobody reported is "—", never $0. */
export function formatUsd(usd: number | null, locale: string): string {
  if (usd === null) return "—";
  return numberFormat(locale, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(usd);
}

/** A part of a whole (0.42) as a whole percentage the app language's way ("42%", "42 %"). */
export function formatPercent(part: number, locale: string): string {
  return numberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(part);
}

/** The keys that press the dialog's filled button: ⌘↩ on Apple devices, Ctrl+Enter elsewhere. */
export function draftShortcutKeys(os: string, userAgent: string): string {
  if (os === "ios" || os === "macos") return "⌘↩";
  if (os === "web" && /Mac|iPhone|iPad/.test(userAgent)) return "⌘↩";
  return "Ctrl+Enter";
}

const FILE_ICONS: Record<string, string> = {
  md: "FileText",
  png: "Image",
  jpg: "Image",
  jpeg: "Image",
  gif: "Image",
  webp: "Image",
  csv: "Sheet",
  tsv: "Sheet",
  xlsx: "Sheet",
  pdf: "FileType",
};

/** The Lucide icon a file row shows: Folder for a folder, else by extension, else File. */
export function fileIconName(name: string, isDirectory: boolean): string {
  if (isDirectory) return "Folder";
  const dot = name.lastIndexOf(".");
  return (dot > 0 && FILE_ICONS[name.slice(dot + 1).toLowerCase()]) || "File";
}
