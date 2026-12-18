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

/** A cost in US dollars written the app language's way; a cost nobody reported is "—", never $0. */
export function formatUsd(usd: number | null, locale: string): string {
  if (usd === null) return "—";
  return numberFormat(locale, { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(usd);
}

/** The keys that press the dialog's filled button: ⌘↩ on Apple devices, Ctrl+Enter elsewhere. */
export function draftShortcutKeys(os: string, userAgent: string): string {
  if (os === "ios" || os === "macos") return "⌘↩";
  if (os === "web" && /Mac|iPhone|iPad/.test(userAgent)) return "⌘↩";
  return "Ctrl+Enter";
}
