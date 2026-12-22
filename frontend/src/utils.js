export const iconosCategoria = {
  Herramientas: "🔧",
  Insumos: "📇",
  Pasajes: "🚗",
  Otros: "📦",
};

export const VALID_CATEGORIES = new Set(Object.keys(iconosCategoria));

export const AUTO_GUEST_REGEX = /^invitado\s+(\d+)$/i;

const moneyFormatter = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const shortDateFormatter = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "short",
});

export function formatMoney(value) {
  return moneyFormatter.format(Number(value) || 0);
}

export function formatRelativeDate(isoString, now = new Date()) {
  if (!isoString || typeof isoString !== "string") {
    return "Reciente";
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "Reciente";
  }

  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((startOfNow.getTime() - startOfDate.getTime()) / 86_400_000);

  if (diffDays === 0) return "Hoy";
  if (diffDays === 1) return "Ayer";
  return shortDateFormatter.format(date);
}

export function normalizeDisplayName(name) {
  return String(name ?? "").trim().replace(/\s+/g, " ");
}

export function canonicalName(name) {
  return normalizeDisplayName(name)
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLocaleLowerCase("es");
}

export function transferKey(transfer) {
  return JSON.stringify([
    transfer.from,
    transfer.to,
    Math.round(Number(transfer.amount) * 100),
  ]);
}

export function normalizeAutoGuestLabel(name) {
  const match = normalizeDisplayName(name).match(AUTO_GUEST_REGEX);
  return match ? `Invitado ${Number(match[1])}` : "";
}

export function autoGuestNumber(label) {
  const match = normalizeDisplayName(label).match(AUTO_GUEST_REGEX);
  return match ? Number(match[1]) : 0;
}

export function autoGuestHue(label) {
  const number = autoGuestNumber(label);
  return (number * 47) % 360;
}

export function initials(name) {
  return normalizeDisplayName(name)
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export function minMax(values) {
  if (!Array.isArray(values) || values.length === 0) {
    return { min: 0, max: 0 };
  }
  let min = Number(values[0]);
  let max = Number(values[0]);
  for (let i = 1; i < values.length; i += 1) {
    const current = Number(values[i]);
    if (current < min) min = current;
    if (current > max) max = current;
  }
  return { min, max };
}

export function generateId() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function copyText(text) {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  if (typeof document === "undefined") {
    throw new Error("No se pudo copiar al portapapeles.");
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, text.length);
  const copied = typeof document.execCommand === "function" && document.execCommand("copy");
  textarea.remove();
  if (!copied) {
    throw new Error("No se pudo copiar al portapapeles.");
  }
}
