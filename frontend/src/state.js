import {
  autoGuestNumber,
  canonicalName,
  normalizeAutoGuestLabel,
  normalizeDisplayName,
} from "./utils.js";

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
  const usedNumbers = new Set();

  expenses.forEach((expense) => {
    const fromName = autoGuestNumber(expense.paidBy ?? "");
    const fromMeta = autoGuestNumber(expense.autoGuest ?? "");
    if (fromName > 0) {
      usedNumbers.add(fromName);
      if (fromName > maxIndex) maxIndex = fromName;
    }
    if (fromMeta > 0) {
      usedNumbers.add(fromMeta);
      if (fromMeta > maxIndex) maxIndex = fromMeta;
    }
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

export function getAlias(eventData, personName) {
  return eventData?.aliases?.[canonicalName(personName)] || "";
}

export function setAlias(eventData, personName, rawAlias) {
  if (!eventData) return;
  eventData.aliases ??= {};
  const key = canonicalName(personName);
  const trimmed = String(rawAlias ?? "").trim();

  if (trimmed) {
    eventData.aliases[key] = trimmed;
  } else {
    delete eventData.aliases[key];
  }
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

export function getPeopleSummary(expenses) {
  const totals = new Map();
  expenses.forEach((expense) => {
    const key = canonicalName(expense.paidBy);
    const current = totals.get(key) ?? { name: expense.paidBy, total: 0 };
    current.total += Number(expense.amount);
    totals.set(key, current);
  });
  return [...totals.values()];
}

export function uniquePeopleNames(expenses) {
  const seen = new Set();
  const names = [];

  expenses.forEach((expense) => {
    const key = canonicalName(expense.paidBy);
    if (!seen.has(key)) {
      seen.add(key);
      names.push(expense.paidBy);
    }
  });

  return names.sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));
}

export function filterExpenses(expenses, nameFilter) {
  const query = canonicalName(nameFilter);
  return expenses
    .map((expense, index) => ({ expense, index }))
    .filter(({ expense }) => !query || canonicalName(expense.paidBy).includes(query));
}

export function computeVacaCardData(eventData) {
  const expenses = Array.isArray(eventData?.expenses) ? eventData.expenses : [];
  const people = getPeopleSummary(expenses);
  const total = people.reduce((sum, person) => sum + Number(person.total), 0);
  const buyers = people.filter((person) => person.total > 0).length;
  const consumers = people.length - buyers;
  const estimatedPeople = Number(eventData?.estimatedPeople) || people.length || 1;
  const progressPercent = Math.min(
    100,
    Math.round((people.length / Math.max(1, estimatedPeople)) * 100),
  );

  return {
    id: eventData.id,
    name: eventData.name,
    type: eventData.type || "Juntada",
    mode: eventData.mode === "simple" ? "simple" : "massive",
    total: Math.round((total + Number.EPSILON) * 100) / 100,
    peopleCount: people.length,
    estimatedPeople,
    buyers,
    consumers,
    progressPercent,
  };
}

export function computeDashboardMetrics(events) {
  const safeEvents = Array.isArray(events) ? events : [];
  let totalSpentCents = 0;
  let expenseCount = 0;
  let totalPeople = 0;
  let pendingToCollectCents = 0;
  let pendingDebtors = 0;

  safeEvents.forEach((eventData) => {
    const expenses = Array.isArray(eventData?.expenses) ? eventData.expenses : [];
    const grouped = new Map();
    let eventTotalCents = 0;

    expenses.forEach((expense) => {
      const amountCents = Math.round((Number(expense.amount) + Number.EPSILON) * 100);
      const safeCents = Number.isFinite(amountCents) && amountCents > 0 ? amountCents : 0;
      if (safeCents > 0) {
        expenseCount += 1;
      }
      eventTotalCents += safeCents;

      const key = canonicalName(expense.paidBy);
      const existing = grouped.get(key) ?? { key, paidCents: 0 };
      existing.paidCents += safeCents;
      grouped.set(key, existing);
    });

    totalSpentCents += eventTotalCents;
    const people = [...grouped.values()].sort((a, b) => a.key.localeCompare(b.key, "es"));
    totalPeople += people.length;

    if (people.length > 0 && eventTotalCents > 0) {
      const baseShareCents = Math.floor(eventTotalCents / people.length);
      const remainder = eventTotalCents - baseShareCents * people.length;

      people.forEach((person, index) => {
        const fairShareCents = baseShareCents + (index < remainder ? 1 : 0);
        const balanceCents = person.paidCents - fairShareCents;
        if (balanceCents > 0) {
          pendingToCollectCents += balanceCents;
        } else if (balanceCents < 0) {
          pendingDebtors += 1;
        }
      });
    }
  });

  return {
    totalSpent: totalSpentCents / 100,
    expenseCount,
    vacasCount: safeEvents.length,
    totalPeople,
    pendingToCollect: pendingToCollectCents / 100,
    pendingDebtors,
  };
}

export function getRecentActivity(events, { limit = 5, onlyPaid = true, query = "" } = {}) {
  const safeEvents = Array.isArray(events) ? events : [];
  const normalizedQuery = canonicalName(query);
  const items = [];

  safeEvents.forEach((eventData, eventIndex) => {
    const expenses = Array.isArray(eventData?.expenses) ? eventData.expenses : [];
    expenses.forEach((expense, expenseIndex) => {
      const amount = Math.round((Number(expense.amount) + Number.EPSILON) * 100) / 100;
      if (onlyPaid && amount <= 0) return;

      if (normalizedQuery) {
        const haystack = canonicalName(
          `${expense.description} ${expense.paidBy} ${eventData.name} ${expense.category}`,
        );
        if (!haystack.includes(normalizedQuery)) return;
      }

      const timestamp = expense.createdAt ? Date.parse(expense.createdAt) : Number.NaN;
      items.push({
        eventId: eventData.id,
        eventName: eventData.name,
        paidBy: expense.paidBy,
        description: expense.description || "Sin descripción",
        category: expense.category || "Otros",
        amount: Number.isFinite(amount) && amount >= 0 ? amount : 0,
        createdAt: expense.createdAt || null,
        sortTime: Number.isFinite(timestamp) ? timestamp : 0,
        sortOrder: eventIndex * 10_000 + expenseIndex,
      });
    });
  });

  items.sort((a, b) => {
    if (a.sortTime !== b.sortTime) return b.sortTime - a.sortTime;
    return b.sortOrder - a.sortOrder;
  });

  return typeof limit === "number" && limit > 0 ? items.slice(0, limit) : items;
}

export function computeCategoryBreakdown(events) {
  const safeEvents = Array.isArray(events) ? events : [];
  const map = new Map();
  let grandTotalCents = 0;

  safeEvents.forEach((eventData) => {
    const expenses = Array.isArray(eventData?.expenses) ? eventData.expenses : [];
    expenses.forEach((expense) => {
      const amountCents = Math.round((Number(expense.amount) + Number.EPSILON) * 100);
      if (!Number.isFinite(amountCents) || amountCents <= 0) return;

      const category = expense.category || "Otros";
      const entry = map.get(category) ?? { category, totalCents: 0, count: 0 };
      entry.totalCents += amountCents;
      entry.count += 1;
      map.set(category, entry);
      grandTotalCents += amountCents;
    });
  });

  return [...map.values()]
    .map((entry) => ({
      category: entry.category,
      total: entry.totalCents / 100,
      count: entry.count,
      percent: grandTotalCents > 0 ? Math.round((entry.totalCents / grandTotalCents) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

export function computeStatsSummary(events) {
  const safeEvents = Array.isArray(events) ? events : [];
  let totalCents = 0;
  let paidCount = 0;
  let highestCents = 0;
  let highestPayer = "";
  const people = new Set();

  safeEvents.forEach((eventData) => {
    const expenses = Array.isArray(eventData?.expenses) ? eventData.expenses : [];
    expenses.forEach((expense) => {
      people.add(canonicalName(expense.paidBy));
      const amountCents = Math.round((Number(expense.amount) + Number.EPSILON) * 100);
      if (!Number.isFinite(amountCents) || amountCents <= 0) return;
      totalCents += amountCents;
      paidCount += 1;
      if (amountCents > highestCents) {
        highestCents = amountCents;
        highestPayer = expense.paidBy;
      }
    });
  });

  return {
    totalSpent: totalCents / 100,
    paidCount,
    averageExpense: paidCount > 0 ? Math.round(totalCents / paidCount) / 100 : 0,
    highestExpense: highestCents / 100,
    highestPayer,
    peopleCount: people.size,
  };
}

export function computeTopPayers(events, limit = 5) {
  const safeEvents = Array.isArray(events) ? events : [];
  const map = new Map();
  let grandTotalCents = 0;

  safeEvents.forEach((eventData) => {
    const expenses = Array.isArray(eventData?.expenses) ? eventData.expenses : [];
    expenses.forEach((expense) => {
      const amountCents = Math.round((Number(expense.amount) + Number.EPSILON) * 100);
      if (!Number.isFinite(amountCents) || amountCents <= 0) return;

      const key = canonicalName(expense.paidBy);
      const entry = map.get(key) ?? { name: expense.paidBy, totalCents: 0, count: 0 };
      entry.totalCents += amountCents;
      entry.count += 1;
      map.set(key, entry);
      grandTotalCents += amountCents;
    });
  });

  const sorted = [...map.values()]
    .map((entry) => ({
      name: entry.name,
      total: entry.totalCents / 100,
      count: entry.count,
      percent: grandTotalCents > 0 ? Math.round((entry.totalCents / grandTotalCents) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);

  return typeof limit === "number" && limit > 0 ? sorted.slice(0, limit) : sorted;
}

export function getCategoryExpenses(events, category, limit = 5) {
  const target = canonicalName(category);
  if (!target) return [];
  return getRecentActivity(events, { limit: 0, onlyPaid: true })
    .filter((item) => canonicalName(item.category) === target)
    .slice(0, limit > 0 ? limit : undefined);
}
