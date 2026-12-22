export const iconosCategoria = {
  Herramientas: "🔧",
  Insumos: "📇",
  Pasajes: "🚗",
  Otros: "📦",
};

export const VALID_CATEGORIES = new Set(Object.keys(iconosCategoria));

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

export function transferKey(transfer) {
  return JSON.stringify([
    transfer.from,
    transfer.to,
    Math.round(Number(transfer.amount) * 100),
  ]);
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
