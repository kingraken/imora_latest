export const BACKEND_MISSING_TEXT = "Ma'lumot backenddan kelmadi";
export const CALCULATING_TEXT = "Hisob-kitob qilinmoqda";

export function textOrFallback(value) {
  if (value === null || value === undefined || value === "") return BACKEND_MISSING_TEXT;
  return value;
}

export function formatMoney(value, currency) {
  if (value === null || value === undefined || value === "") return CALCULATING_TEXT;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return BACKEND_MISSING_TEXT;
  return `${numeric.toLocaleString("uz-UZ")} ${currency || ""}`.trim();
}

export function formatAmountObject(amountObject) {
  if (!amountObject) return BACKEND_MISSING_TEXT;
  return formatMoney(amountObject.amount, amountObject.currency);
}
