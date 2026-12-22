import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { calculateSplit, extractApiError, toExpensePayload } from "../src/core/api.js";
import { formatRelativeDate, minMax, transferKey } from "../src/core/format.js";
import { generateId } from "../src/core/id.js";
import { canonicalName } from "../src/core/names.js";
import {
  STORAGE_KEY,
  STORAGE_VERSION,
  clearMemoryStorage,
  getUserName,
  hasStorageWarning,
  loadEvents,
  parseBackup,
  saveEvents,
  serializeBackup,
  setUserName,
} from "../src/core/storage.js";
import {
  createStore,
  loadInitialStoreState,
  persistStoreState,
} from "../src/core/store.js";
import { getAlias, setAlias } from "../src/domain/aliases.js";
import {
  addNonBuyerNames,
  applyRenameAutoGuest,
  buildAutoGuests,
  getPendingAutoGuestLabel,
  isPendingAutoGuest,
  nextAutoGuestNumber,
} from "../src/domain/guests.js";
import {
  computeCategoryBreakdown,
  computeDashboardMetrics,
  computeStatsSummary,
  computeTopPayers,
  computeVacaCardData,
  getCategoryExpenses,
  getRecentActivity,
} from "../src/domain/selectors.js";
import { applyImportedBackup } from "../src/features/backup/backup.controller.js";
import {
  buildWhatsappShareText,
  initSettlement,
  sanitizePaidTransfers,
} from "../src/features/settlement/settlement.controller.js";

function createMemoryWebStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => {
      data.set(k, String(v));
    },
    dump: () => Object.fromEntries(data.entries()),
  };
}

describe("auto guests", () => {
  it("never duplicates Invitado N when the highest guest was renamed", () => {
    const expenses = [
      { paidBy: "Ana", amount: 100, category: "Insumos", description: "Asado" },
      { paidBy: "Invitado 1", amount: 0, category: "Otros", description: "No compró", autoGuest: "Invitado 1" },
      { paidBy: "Pedro", amount: 0, category: "Otros", description: "No compró", autoGuest: "Invitado 2", guestRenamed: true },
    ];

    assert.equal(nextAutoGuestNumber(expenses), 3);
    const created = buildAutoGuests(expenses, 2);
    assert.deepEqual(
      created.map((g) => g.paidBy),
      ["Invitado 3", "Invitado 4"],
    );
  });

  it("removes renamed guests from pending auto-guest state while keeping autoGuest metadata", () => {
    const eventData = {
      aliases: { "invitado 1": "@invitado" },
      expenses: [
        { paidBy: "Ana", amount: 100, category: "Insumos", description: "Asado" },
        { paidBy: "Invitado 1", amount: 0, category: "Otros", description: "No compró", autoGuest: "Invitado 1", guestRenamed: false },
      ],
    };
    const result = {
      people: [
        { name: "Ana", totalPaid: 100, fairShare: 50, balance: 50 },
        { name: "Invitado 1", totalPaid: 0, fairShare: 50, balance: -50 },
      ],
      transfers: [{ from: "Invitado 1", to: "Ana", amount: 50 }],
    };

    assert.equal(isPendingAutoGuest(eventData.expenses[1]), true);
    assert.equal(getPendingAutoGuestLabel(eventData.expenses, "Invitado 1"), "Invitado 1");

    const outcome = applyRenameAutoGuest(eventData, result, "Invitado 1", "Carlos");
    assert.equal(outcome.ok, true);
    assert.equal(eventData.expenses[1].paidBy, "Carlos");
    assert.equal(eventData.expenses[1].autoGuest, "Invitado 1");
    assert.equal(eventData.expenses[1].guestRenamed, true);
    assert.equal(isPendingAutoGuest(eventData.expenses[1]), false);
    assert.equal(getPendingAutoGuestLabel(eventData.expenses, "Carlos"), "");
    assert.equal(getAlias(eventData, "Carlos"), "@invitado");
    assert.equal(getAlias(eventData, "Invitado 1"), "");
    assert.equal(result.people[1].name, "Carlos");
    assert.equal(result.transfers[0].from, "Carlos");
  });

  it("deduplicates non-buyer names case-insensitively", () => {
    const expenses = [{ paidBy: "Ana", amount: 50, category: "Otros", description: "Pan" }];
    const outcome = addNonBuyerNames(expenses, "ana, Luis, luis, Sofia");
    assert.equal(outcome.addedCount, 2);
    assert.deepEqual(outcome.addedNames, ["Luis", "Sofia"]);
  });
});

describe("aliases", () => {
  it("sets and deletes alias when cleared", () => {
    const eventData = { aliases: {} };
    setAlias(eventData, "Lucas", "@lucas");
    assert.equal(getAlias(eventData, "lucas"), "@lucas");

    setAlias(eventData, "LUCAS", "   ");
    assert.equal(getAlias(eventData, "Lucas"), "");
    assert.equal("lucas" in eventData.aliases, false);
  });
});

describe("utils", () => {
  it("normalizes names consistently across accents and whitespace", () => {
    assert.equal(canonicalName("  José   Pérez "), canonicalName("jose perez"));
  });

  it("creates unambiguous transfer keys with cent-level amounts", () => {
    assert.notEqual(
      transferKey({ from: "A->B", to: "C", amount: 10 }),
      transferKey({ from: "A", to: "B->C", amount: 10 }),
    );
    assert.equal(
      transferKey({ from: "Ana", to: "Beto", amount: 10 }),
      transferKey({ from: "Ana", to: "Beto", amount: 10.001 }),
    );
  });

  it("computes minMax on very large arrays without overflowing the stack", () => {
    const values = Array.from({ length: 200_000 }, (_, i) => i - 50_000);
    const { min, max } = minMax(values);
    assert.equal(min, -50_000);
    assert.equal(max, 149_999);
  });

  it("generates fallback IDs when crypto.randomUUID is unavailable", () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    Object.defineProperty(globalThis, "crypto", {
      value: {
        getRandomValues(arr) {
          for (let i = 0; i < arr.length; i += 1) arr[i] = (i * 13 + 7) & 0xff;
          return arr;
        },
      },
      configurable: true,
    });
    try {
      const id = generateId();
      assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, "crypto", originalDescriptor);
      }
    }
  });
});

describe("storage and backup", () => {
  it("migrates v1 raw array format and saves v3 wrapped schema", () => {
    clearMemoryStorage();
    const store = createMemoryWebStorage();
    store.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          id: "evt-1",
          name: "Asado",
          type: "Asado",
          estimatedPeople: 4,
          aliases: { Ana: "@ana" },
          expenses: [
            { paidBy: "Pedro", amount: 0, category: "Otros", description: "No compró", autoGuest: "Invitado 1" },
          ],
        },
      ]),
    );

    const events = loadEvents(store);
    assert.equal(events.length, 1);
    assert.equal(events[0].expenses[0].guestRenamed, true);
    assert.equal(events[0].aliases.ana, "@ana");

    saveEvents(events, "evt-1", store);
    const saved = JSON.parse(store.getItem(STORAGE_KEY));
    assert.equal(saved.version, STORAGE_VERSION);
    assert.equal(saved.version, 3);
    assert.equal(saved.events.length, 1);
  });

  it("preserves paid transfer markers through backup import", () => {
    const eventData = {
      id: "evt-1",
      name: "Viaje",
      expenses: [],
      paidTransfers: ['["Ana","Beto",1000]'],
    };
    const imported = parseBackup(serializeBackup([eventData], "evt-1"));

    assert.deepEqual(imported.events[0].paidTransfers, ['["Ana","Beto",1000]']);
  });

  it("falls back to memory when localStorage throws", () => {
    clearMemoryStorage();
    const brokenStore = {
      getItem() {
        throw new Error("SecurityError");
      },
      setItem() {
        throw new Error("QuotaExceededError");
      },
    };

    const events = loadEvents(brokenStore);
    assert.equal(events.length, 1);
    events[0].name = "En memoria";
    const ok = saveEvents(events, events[0].id, brokenStore);
    assert.equal(ok, false);

    const reloaded = loadEvents(brokenStore);
    assert.equal(reloaded[0].name, "En memoria");
    assert.equal(hasStorageWarning(), true);
  });

  it("handles a localStorage accessor that throws", () => {
    clearMemoryStorage();
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      get() {
        throw new Error("SecurityError");
      },
    });

    try {
      assert.equal(getUserName(), "");
      assert.equal(hasStorageWarning(), true);
    } finally {
      if (previousWindow) {
        Object.defineProperty(globalThis, "window", previousWindow);
      } else {
        delete globalThis.window;
      }
    }
  });

  it("round-trips backup JSON and rejects invalid backups", () => {
    const events = [
      {
        id: "evt-1",
        name: "Viaje",
        type: "Viaje",
        estimatedPeople: 5,
        aliases: { ana: "@ana" },
        expenses: [{ paidBy: "Ana", description: "Hotel", category: "Otros", amount: 120.5 }],
      },
    ];
    const json = serializeBackup(events, "evt-1");
    const parsed = parseBackup(json);
    assert.equal(parsed.activeEventId, "evt-1");
    assert.equal(parsed.events[0].expenses[0].amount, 120.5);

    assert.throws(() => parseBackup("{not-json"), /JSON válido/);
    assert.throws(() => parseBackup(JSON.stringify({ events: [] })), /no contiene eventos/);
    assert.throws(
      () => parseBackup(JSON.stringify({ events: [{ name: "X", expenses: [{ paidBy: "Ana", amount: -5 }] }] })),
      /monto inválido/,
    );
  });
});

describe("api client", () => {
  it("strips frontend-only metadata from payload", () => {
    const payload = toExpensePayload([
      {
        paidBy: "Pedro",
        description: "No compró",
        category: "Otros",
        amount: 0,
        autoGuest: "Invitado 1",
        guestRenamed: true,
      },
    ]);
    assert.deepEqual(payload, [
      { paidBy: "Pedro", description: "No compró", category: "Otros", amount: 0 },
    ]);
  });

  it("extracts error messages from custom { error } and ProblemDetails responses", () => {
    assert.equal(extractApiError({ error: "Monto inválido." }, 400), "Monto inválido.");
    assert.equal(extractApiError({ title: "One or more validation errors occurred." }, 400), "One or more validation errors occurred.");
    assert.equal(
      extractApiError({ errors: { PaidBy: ["Campo requerido."] } }, 400),
      "Campo requerido.",
    );
    assert.equal(extractApiError(null, 502), "El servidor respondió 502.");
  });

  it("sends clean payload and returns server response", async () => {
    let capturedBody = null;
    const response = await calculateSplit(
      [{ paidBy: "Ana", description: "Pan", category: "Insumos", amount: 10.123, autoGuest: "Invitado 1" }],
      {
        apiUrl: "http://example.test/api/split",
        fetchImpl: async (_url, opts) => {
          capturedBody = JSON.parse(opts.body);
          return {
            ok: true,
            status: 200,
            json: async () => ({ total: 10.12, people: [], transfers: [] }),
          };
        },
      },
    );

    assert.equal(response.total, 10.12);
    assert.deepEqual(capturedBody, [
      { paidBy: "Ana", description: "Pan", category: "Insumos", amount: 10.12 },
    ]);
  });
});

describe("dashboard selectors and profile", () => {
  it("computes dashboard metrics across multiple vacas", () => {
    const events = [
      {
        id: "e1",
        name: "Asado",
        mode: "simple",
        estimatedPeople: 4,
        expenses: [
          { paidBy: "Ana", description: "Carne", category: "Insumos", amount: 100 },
          { paidBy: "Beto", description: "No compró", category: "Otros", amount: 0 },
        ],
      },
      {
        id: "e2",
        name: "Viaje",
        mode: "massive",
        estimatedPeople: 2,
        expenses: [
          { paidBy: "Carla", description: "Pasajes", category: "Pasajes", amount: 60 },
          { paidBy: "Diego", description: "No compró", category: "Otros", amount: 0 },
          { paidBy: "Elena", description: "No compró", category: "Otros", amount: 0 },
        ],
      },
    ];

    const metrics = computeDashboardMetrics(events);
    assert.equal(metrics.totalSpent, 160);
    assert.equal(metrics.expenseCount, 2);
    assert.equal(metrics.vacasCount, 2);
    assert.equal(metrics.totalPeople, 5);
    // Asado: Ana +50, Beto -50. Viaje: Carla +40, Diego -20, Elena -20.
    assert.equal(metrics.pendingToCollect, 90);
    assert.equal(metrics.pendingDebtors, 3);
  });

  it("caps vaca progress at 100% and preserves mode", () => {
    const data = computeVacaCardData({
      id: "e1",
      name: "Fiesta",
      mode: "simple",
      estimatedPeople: 2,
      expenses: [
        { paidBy: "Ana", amount: 50 },
        { paidBy: "Beto", amount: 0 },
        { paidBy: "Carla", amount: 0 },
      ],
    });
    assert.equal(data.mode, "simple");
    assert.equal(data.peopleCount, 3);
    assert.equal(data.buyers, 1);
    assert.equal(data.consumers, 2);
    assert.equal(data.progressPercent, 100);
  });

  it("sorts recent activity newest first and filters paid movements", () => {
    const events = [
      {
        id: "e1",
        name: "Asado",
        expenses: [
          { paidBy: "Ana", description: "Viejo", category: "Insumos", amount: 10, createdAt: "2026-12-18T10:00:00Z" },
          { paidBy: "Beto", description: "No compró", category: "Otros", amount: 0, createdAt: "2026-12-19T12:00:00Z" },
          { paidBy: "Carla", description: "Nuevo", category: "Pasajes", amount: 50, createdAt: "2026-12-19T11:00:00Z" },
        ],
      },
    ];

    const paidOnly = getRecentActivity(events, { limit: 5, onlyPaid: true });
    assert.deepEqual(paidOnly.map((i) => i.description), ["Nuevo", "Viejo"]);

    const allFiltered = getRecentActivity(events, { limit: 0, onlyPaid: false, query: "beto" });
    assert.equal(allFiltered.length, 1);
    assert.equal(allFiltered[0].paidBy, "Beto");
  });

  it("computes category breakdown sorted by total descending", () => {
    const events = [
      {
        id: "e1",
        name: "Vaca",
        expenses: [
          { paidBy: "Ana", category: "Pasajes", amount: 75 },
          { paidBy: "Beto", category: "Insumos", amount: 25 },
          { paidBy: "Carla", category: "Otros", amount: 0 },
        ],
      },
    ];

    const breakdown = computeCategoryBreakdown(events);
    assert.equal(breakdown.length, 2);
    assert.equal(breakdown[0].category, "Pasajes");
    assert.equal(breakdown[0].percent, 75);
    assert.equal(breakdown[1].category, "Insumos");
    assert.equal(breakdown[1].percent, 25);
  });

  it("formats relative dates accurately", () => {
    const now = new Date(2026, 11, 19, 15, 0, 0);
    assert.equal(formatRelativeDate(new Date(2026, 11, 19, 8, 0, 0).toISOString(), now), "Hoy");
    assert.equal(formatRelativeDate(new Date(2026, 11, 18, 22, 0, 0).toISOString(), now), "Ayer");
    assert.equal(formatRelativeDate(null, now), "Reciente");
    assert.equal(formatRelativeDate("not-a-date", now), "Reciente");
  });

  it("persists and trims user name", () => {
    clearMemoryStorage();
    const store = createMemoryWebStorage();
    assert.equal(getUserName(store), "");
    setUserName("  Juan   Pérez  ", store);
    assert.equal(getUserName(store), "Juan Pérez");
  });

  it("computes stats summary, top payers, and category drill-down", () => {
    const events = [
      {
        id: "e1",
        name: "Asado",
        expenses: [
          { paidBy: "Ana", description: "Carne", category: "Insumos", amount: 120 },
          { paidBy: "ana", description: "Carbón", category: "Insumos", amount: 30 },
          { paidBy: "Beto", description: "Taxi", category: "Pasajes", amount: 50 },
          { paidBy: "Carla", description: "No compró", category: "Otros", amount: 0 },
        ],
      },
    ];

    const summary = computeStatsSummary(events);
    assert.equal(summary.totalSpent, 200);
    assert.equal(summary.paidCount, 3);
    assert.equal(summary.averageExpense, 66.67);
    assert.equal(summary.highestExpense, 120);
    assert.equal(summary.highestPayer, "Ana");
    assert.equal(summary.peopleCount, 3);

    const payers = computeTopPayers(events, 5);
    assert.equal(payers.length, 2);
    assert.equal(payers[0].name, "Ana");
    assert.equal(payers[0].total, 150);
    assert.equal(payers[0].count, 2);
    assert.equal(payers[0].percent, 75);
    assert.equal(payers[1].name, "Beto");
    assert.equal(payers[1].percent, 25);

    const insumos = getCategoryExpenses(events, "Insumos", 5);
    assert.equal(insumos.length, 2);
    assert.equal(insumos[0].description, "Carbón");
  });
});

describe("core store", () => {
  it("notifies subscribers on setState, resolves active event, and persists", () => {
    clearMemoryStorage();
    const webStorage = createMemoryWebStorage();
    const initial = loadInitialStoreState({ storage: webStorage });
    const store = createStore(initial);

    let notifications = 0;
    const unsubscribe = store.subscribe(() => {
      notifications += 1;
    });

    const newExpense = {
      paidBy: "Lucía",
      description: "Hielo",
      category: "Insumos",
      amount: 15,
    };
    store.setState({ expenses: [newExpense], hasPendingChanges: true });
    assert.equal(notifications, 1);
    assert.equal(store.getActiveEvent().id, store.getState().activeEventId);

    const saved = persistStoreState(store, { storage: webStorage });
    assert.equal(saved, true);
    const reloaded = loadEvents(webStorage);
    assert.equal(reloaded[0].expenses.length, 1);
    assert.equal(reloaded[0].expenses[0].paidBy, "Lucía");

    unsubscribe();
    store.setState({ hasPendingChanges: false });
    assert.equal(notifications, 1);
  });
});

describe("backup feature", () => {
  it("does not overwrite store if user cancels import and applies when confirmed", () => {
    const store = createStore({
      events: [{ id: "old", name: "Original", type: "Asado", expenses: [] }],
      activeEventId: "old",
      expenses: [],
      paidTransfers: new Set(["old"]),
    });

    const rawBackup = serializeBackup(
      [
        {
          id: "new-1",
          name: "Viaje al mar",
          type: "Viaje",
          estimatedPeople: 4,
          aliases: {},
          paidTransfers: ["ana->beto:20.00"],
          expenses: [{ paidBy: "Ana", description: "Peaje", category: "Pasajes", amount: 40 }],
        },
      ],
      "new-1",
    );

    const cancelled = applyImportedBackup(store, rawBackup, { confirmFn: () => false });
    assert.equal(cancelled.applied, false);
    assert.equal(cancelled.cancelled, true);
    assert.equal(store.getState().activeEventId, "old");

    const applied = applyImportedBackup(store, rawBackup, { confirmFn: () => true });
    assert.equal(applied.applied, true);
    assert.equal(applied.count, 1);
    assert.equal(store.getState().activeEventId, "new-1");
    assert.equal(store.getState().expenses.length, 1);
    assert.equal(store.getState().paidTransfers.has("ana->beto:20.00"), true);
  });
});

describe("settlement feature", () => {
  it("builds WhatsApp share text including recipient aliases and sanitizes paid keys", () => {
    const result = {
      total: 100,
      people: [
        { name: "Ana", totalPaid: 100, fairShare: 50, balance: 50 },
        { name: "Beto", totalPaid: 0, fairShare: 50, balance: -50 },
      ],
      transfers: [{ from: "Beto", to: "Ana", amount: 50 }],
    };
    const eventData = { aliases: { ana: "3001234567" } };

    const text = buildWhatsappShareText({ result, eventData });
    assert.match(text, /\*Resumen InDivizia\*/);
    assert.match(text, /Beto le transfiere \$\s+50,00 a Ana \(llave\/cuenta: 3001234567\)/);

    const validKey = transferKey(result.transfers[0]);
    const sanitized = sanitizePaidTransfers(result, [validKey, "stale->key:10.00"]);
    assert.deepEqual([...sanitized], [validKey]);
  });

  it("preserves paidTransfers when clearQuotas confirmation is cancelled and clears on confirm", () => {
    const elements = new Map(
      [
        "#resultados",
        "#balancesList",
        "#transfersList",
        "#transfersProgress",
        "#totalGastado",
        "#cantidadPersonas",
        "#cuotaJusta",
        "#cantidadPagos",
        "#checkFinal",
        "#balancesHint",
      ].map((id) => [
        id,
        {
          hidden: false,
          textContent: "",
          replaceChildren() {},
          addEventListener() {},
        },
      ]),
    );
    const key = "beto->ana:50.00";
    const eventObj = { id: "e1", expenses: [], paidTransfers: [key] };
    const store = createStore({
      events: [eventObj],
      activeEventId: "e1",
      expenses: [],
      resultadoActual: { total: 100, people: [], transfers: [] },
      paidTransfers: new Set([key]),
      hasPendingChanges: false,
    });
    const messages = [];
    let confirmResponse = false;
    const settlement = initSettlement({
      $: (sel) => elements.get(sel) || null,
      store,
      toast: { showToast: (msg) => messages.push(msg) },
      saveState: () => true,
      confirmFn: () => confirmResponse,
      onRenameGuest: () => {},
    });

    settlement.clearQuotas({ confirm: true });
    assert.equal(store.getState().paidTransfers.has(key), true);
    assert.ok(store.getState().resultadoActual);

    confirmResponse = true;
    settlement.clearQuotas({ confirm: true });
    assert.equal(store.getState().paidTransfers.size, 0);
    assert.equal(store.getState().resultadoActual, null);
    assert.equal(elements.get("#resultados").hidden, true);
    assert.match(messages[0], /Cuotas limpiadas/);
  });
});
