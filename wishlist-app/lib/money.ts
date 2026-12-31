/** The currencies you can pick for a price. The first one is used until someone picks another. */
export const CURRENCIES = ["HUF", "EUR", "USD", "GBP", "CHF", "PLN", "CZK", "RON"];

/** What prices were shown in before items had their own currency */
const OLD_CURRENCY = "USD";

export function formatPrice(price: number | null | undefined, currency: string | null | undefined): string {
  if (price == null) return "—";
  const code = currency ?? OLD_CURRENCY;
  const amount = Number(price);
  // Forints are written the Hungarian way, and nobody uses fillér any more
  const digits = code === "HUF" && Number.isInteger(amount) ? 0 : 2;
  return new Intl.NumberFormat(code === "HUF" ? "hu-HU" : "en-US", {
    style: "currency",
    currency: code,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
    .format(amount)
    .replace(/\s/g, "\u00a0"); // browsers disagree on which space to use
}

/** Very roughly what one unit is worth in forints. Only good enough for sorting by price. */
const ROUGHLY_IN_HUF: Record<string, number> = {
  HUF: 1, EUR: 390, USD: 340, GBP: 450, CHF: 420, PLN: 92, CZK: 16, RON: 77,
};

/** For sorting a list with mixed currencies. Never show this number. */
export function roughValue(price: number, currency: string): number {
  return Number(price) * (ROUGHLY_IN_HUF[currency] ?? 1);
}

const STORAGE_KEY = "currency";

/** The currency this browser used last */
export function lastCurrency(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && CURRENCIES.includes(saved)) return saved;
  } catch {
    // Storage can be blocked; the default is fine
  }
  return CURRENCIES[0];
}

export function rememberCurrency(currency: string) {
  try {
    localStorage.setItem(STORAGE_KEY, currency);
  } catch {
    // Not worth telling anyone about
  }
}
