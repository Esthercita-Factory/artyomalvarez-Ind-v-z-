import { VALID_CATEGORIES } from "./format.js";
import { generateId } from "./id.js";
import {
  canonicalName,
  normalizeAutoGuestLabel,
  normalizeDisplayName,
} from "./names.js";

export const STORAGE_VERSION = 3;
export const STORAGE_KEY = "indivizia_events";
export const ACTIVE_EVENT_KEY = "indivizia_active_event";
export const MODE_KEY = "indivizia_mode";
export const USER_NAME_KEY = "indivizia_user_name";

const memoryStorage = new Map();
let persistenceUnavailable = false;

function getDefaultStorage() {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch (error) {
    persistenceUnavailable = true;
    console.warn("No se pudo acceder a localStorage. Los cambios serán temporales.", error);
  }

  persistenceUnavailable = true;
  return null;
}

export function hasStorageWarning() {
  return persistenceUnavailable;
}

export function storageGet(key, storage = getDefaultStorage()) {
  try {
    if (storage) {
      return storage.getItem(key);
    }
  } catch (error) {
    persistenceUnavailable = true;
    console.warn(`No se pudo leer localStorage (${key}). Usando memoria temporal.`, error);
  }
  if (!storage) persistenceUnavailable = true;
  return memoryStorage.get(key) ?? null;
}

export function storageSet(key, value, storage = getDefaultStorage()) {
  const serialized = String(value);
  memoryStorage.set(key, serialized);
  try {
    if (storage) {
      storage.setItem(key, serialized);
      persistenceUnavailable = false;
      return true;
    }
  } catch (error) {
    persistenceUnavailable = true;
    console.warn(`No se pudo guardar en localStorage (${key}). Usando memoria temporal.`, error);
  }
  if (!storage) persistenceUnavailable = true;
  return false;
}

export function clearMemoryStorage() {
  memoryStorage.clear();
  persistenceUnavailable = false;
}

export function hydrateExpense(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const paidBy = normalizeDisplayName(raw.paidBy);
  const autoGuest = normalizeDisplayName(raw.autoGuest) || normalizeAutoGuestLabel(paidBy);
  const guestRenamed = Boolean(
    raw.guestRenamed || (autoGuest && paidBy && canonicalName(paidBy) !== canonicalName(autoGuest)),
  );
  const category = VALID_CATEGORIES.has(raw.category) ? raw.category : "Otros";
  const amount = Math.round((Number(raw.amount) + Number.EPSILON) * 100) / 100;

  const expense = {
    paidBy,
    description: typeof raw.description === "string" && raw.description.trim()
      ? raw.description.trim()
      : "Sin descripción",
    category,
    amount: Number.isFinite(amount) && amount >= 0 ? amount : 0,
  };

  if (autoGuest) {
    expense.autoGuest = autoGuest;
    if (guestRenamed) {
      expense.guestRenamed = true;
    }
  }

  if (typeof raw.createdAt === "string" && raw.createdAt.trim()) {
    expense.createdAt = raw.createdAt.trim();
  }

  return expense;
}

export function createDefaultEvent() {
  return {
    id: generateId(),
    name: "Mi primera vaca",
    type: "Juntada",
    mode: "massive",
    estimatedPeople: 10,
    aliases: {},
    paidTransfers: [],
    expenses: [],
  };
}

function hydrateEvent(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const name = normalizeDisplayName(raw.name) || "Evento sin nombre";
  const estimated = Number(raw.estimatedPeople);
  const estimatedPeople = Number.isInteger(estimated) && estimated >= 2 && estimated <= 500
    ? estimated
    : 10;
  const expenses = Array.isArray(raw.expenses)
    ? raw.expenses.map(hydrateExpense).filter(Boolean)
    : [];
  const aliases = {};
  if (raw.aliases && typeof raw.aliases === "object" && !Array.isArray(raw.aliases)) {
    Object.entries(raw.aliases).forEach(([k, v]) => {
      if (typeof v === "string" && v.trim()) {
        aliases[canonicalName(k)] = v.trim();
      }
    });
  }

  return {
    id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : generateId(),
    name,
    type: typeof raw.type === "string" && raw.type.trim() ? raw.type.trim() : "Juntada",
    mode: raw.mode === "simple" ? "simple" : "massive",
    estimatedPeople,
    aliases,
    paidTransfers: Array.isArray(raw.paidTransfers)
      ? [...new Set(raw.paidTransfers.filter((key) => typeof key === "string" && key.length <= 512))]
      : [],
    expenses,
  };
}

export function loadEvents(storage = getDefaultStorage()) {
  try {
    const raw = storageGet(STORAGE_KEY, storage);
    if (!raw) {
      return [createDefaultEvent()];
    }
    const parsed = JSON.parse(raw);

    // Migración transparente desde v1 (array directo) a v2 ({ version, events }).
    const eventArray = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray(parsed.events)
        ? parsed.events
        : null;

    if (eventArray && eventArray.length > 0) {
      const hydrated = eventArray.map(hydrateEvent).filter(Boolean);
      if (hydrated.length > 0) {
        return hydrated;
      }
    }
  } catch (error) {
    console.warn("No se pudieron recuperar los eventos guardados.", error);
  }

  return [createDefaultEvent()];
}

export function saveEvents(events, activeEventId, storage = getDefaultStorage()) {
  const payload = {
    version: STORAGE_VERSION,
    events,
  };
  const savedEvents = storageSet(STORAGE_KEY, JSON.stringify(payload), storage);
  const savedActive = storageSet(ACTIVE_EVENT_KEY, activeEventId, storage);
  const saved = savedEvents && savedActive;
  persistenceUnavailable = !saved;
  return saved;
}

export function getActiveEventId(events, storage = getDefaultStorage()) {
  const stored = storageGet(ACTIVE_EVENT_KEY, storage);
  if (stored && events.some((event) => event.id === stored)) {
    return stored;
  }
  return events[0].id;
}

export function getMode(storage = getDefaultStorage()) {
  return storageGet(MODE_KEY, storage) === "simple" ? "simple" : "massive";
}

export function setStoredMode(mode, storage = getDefaultStorage()) {
  return storageSet(MODE_KEY, mode === "simple" ? "simple" : "massive", storage);
}

export function getUserName(storage = getDefaultStorage()) {
  return normalizeDisplayName(storageGet(USER_NAME_KEY, storage) ?? "");
}

export function setUserName(name, storage = getDefaultStorage()) {
  return storageSet(USER_NAME_KEY, normalizeDisplayName(name), storage);
}

export function serializeBackup(events, activeEventId) {
  return JSON.stringify(
    {
      version: STORAGE_VERSION,
      exportedAt: new Date().toISOString(),
      activeEventId,
      events,
    },
    null,
    2,
  );
}

export function parseBackup(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("El archivo no contiene un JSON válido.");
  }

  const rawEvents = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray(parsed.events)
      ? parsed.events
      : null;

  if (!rawEvents || rawEvents.length === 0) {
    throw new Error("El archivo no contiene eventos para importar.");
  }

  const events = rawEvents.map((raw, idx) => {
    if (!raw || typeof raw !== "object" || !normalizeDisplayName(raw.name)) {
      throw new Error(`El evento #${idx + 1} no tiene un nombre válido.`);
    }
    if (!Array.isArray(raw.expenses)) {
      throw new Error(`El evento “${raw.name}” no tiene una lista válida de gastos.`);
    }
    for (const item of raw.expenses) {
      if (!item || typeof item !== "object" || !normalizeDisplayName(item.paidBy)) {
        throw new Error(`El evento “${raw.name}” tiene un gasto sin pagador.`);
      }
      const amount = Number(item.amount);
      if (!Number.isFinite(amount) || amount < 0) {
        throw new Error(`El evento “${raw.name}” tiene un gasto con monto inválido.`);
      }
    }
    return hydrateEvent(raw);
  });

  const activeEventId =
    parsed &&
    typeof parsed === "object" &&
    typeof parsed.activeEventId === "string" &&
    events.some((event) => event.id === parsed.activeEventId)
      ? parsed.activeEventId
      : events[0].id;

  return { events, activeEventId };
}
