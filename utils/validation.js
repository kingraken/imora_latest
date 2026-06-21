export function asPositiveNumber(value, field, min = 1, max = 1000000) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    const err = new Error(`${field} noto‘g‘ri kiritilgan`);
    err.status = 400;
    throw err;
  }
  return number;
}

export function cleanText(value, fallback = "") {
  return String(value ?? fallback).trim().slice(0, 500);
}
