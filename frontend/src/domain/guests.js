import {
  autoGuestNumber,
  canonicalName,
  normalizeAutoGuestLabel,
  normalizeDisplayName,
} from "../core/names.js";

/**
 * Devuelve true únicamente si el gasto corresponde a un invitado automático
 * que todavía NO ha sido renombrado por el usuario.
 */
export function isPendingAutoGuest(expense) {
  if (!expense) return false;
  if (expense.guestRenamed) return false;
  const label = expense.autoGuest || normalizeAutoGuestLabel(expense.paidBy ?? "");
  if (!label) return false;
  return canonicalName(expense.paidBy ?? "") === canonicalName(label);
}

/**
 * Devuelve la etiqueta "Invitado N" solo si la persona sigue pendiente de renombrar.
 */
export function getPendingAutoGuestLabel(expenses, personName) {
  const key = canonicalName(personName);
  const expense = expenses.find(
    (item) => canonicalName(item.paidBy) === key && isPendingAutoGuest(item),
  );
  if (!expense) return "";
  return expense.autoGuest || normalizeAutoGuestLabel(expense.paidBy);
}

/**
 * Calcula el próximo número libre para "Invitado N", revisando tanto `paidBy`
 * como `autoGuest` (para no duplicar etiquetas cuando un invitado fue renombrado).
 */
export function nextAutoGuestNumber(expenses) {
  let maxIndex = 0;

  expenses.forEach((expense) => {
    const fromName = autoGuestNumber(expense.paidBy ?? "");
    const fromMeta = autoGuestNumber(expense.autoGuest ?? "");
    if (fromName > maxIndex) maxIndex = fromName;
    if (fromMeta > maxIndex) maxIndex = fromMeta;
  });

  return maxIndex + 1;
}

export function buildAutoGuests(expenses, count) {
  const start = nextAutoGuestNumber(expenses);
  const guests = [];
  for (let i = 0; i < count; i += 1) {
    const autoGuest = `Invitado ${start + i}`;
    guests.push({
      paidBy: autoGuest,
      description: "No compró",
      category: "Otros",
      amount: 0,
      autoGuest,
      guestRenamed: false,
    });
  }
  return guests;
}

export function addNonBuyerNames(expenses, rawText) {
  const names = String(rawText ?? "")
    .split(/,|\n/)
    .map(normalizeDisplayName)
    .filter(Boolean);

  if (names.length === 0) {
    return { addedCount: 0, addedNames: [], emptyInput: true };
  }

  const existingNames = new Set(expenses.map((expense) => canonicalName(expense.paidBy)));
  const addedNames = [];

  names.forEach((name) => {
    const key = canonicalName(name);
    if (!existingNames.has(key)) {
      existingNames.add(key);
      addedNames.push(name);
      expenses.push({
        paidBy: name,
        description: "No compró",
        category: "Otros",
        amount: 0,
      });
    }
  });

  return { addedCount: addedNames.length, addedNames, emptyInput: false };
}

export function applyRenameAutoGuest(eventData, resultadoActual, oldName, rawNewName) {
  const expenses = eventData.expenses;
  const nextName = normalizeDisplayName(rawNewName);
  const oldKey = canonicalName(oldName);

  if (!nextName) {
    return { ok: false, error: "Escribe el nombre de este invitado." };
  }

  if (canonicalName(nextName) === oldKey) {
    return { ok: false, error: "Ese invitado ya tiene ese nombre." };
  }

  const taken = expenses.some(
    (expense) =>
      canonicalName(expense.paidBy) !== oldKey &&
      canonicalName(expense.paidBy) === canonicalName(nextName),
  );
  if (taken) {
    return { ok: false, error: `Ya existe alguien llamado “${nextName}”. Usa otro nombre.` };
  }

  const autoGuest = getPendingAutoGuestLabel(expenses, oldName) || normalizeAutoGuestLabel(oldName);

  expenses.forEach((expense) => {
    if (canonicalName(expense.paidBy) === oldKey) {
      expense.paidBy = nextName;
      if (autoGuest) {
        expense.autoGuest ??= autoGuest;
      }
      expense.guestRenamed = true;
    }
  });

  if (eventData.aliases && eventData.aliases[oldKey] !== undefined) {
    eventData.aliases[canonicalName(nextName)] = eventData.aliases[oldKey];
    delete eventData.aliases[oldKey];
  }

  if (resultadoActual) {
    resultadoActual.people.forEach((person) => {
      if (canonicalName(person.name) === oldKey) person.name = nextName;
    });
    resultadoActual.transfers.forEach((transfer) => {
      if (canonicalName(transfer.from) === oldKey) transfer.from = nextName;
      if (canonicalName(transfer.to) === oldKey) transfer.to = nextName;
    });
  }

  return { ok: true, autoGuest, nextName };
}
