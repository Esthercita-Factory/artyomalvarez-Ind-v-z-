import {
  getActiveEventId,
  getMode,
  getUserName,
  hasStorageWarning,
  loadEvents,
  saveEvents,
} from "./storage.js";

/**
 * Returns the active event from state (falling back to the first event).
 */
export function selectActiveEvent(state) {
  if (!state || !Array.isArray(state.events) || state.events.length === 0) {
    return null;
  }
  return state.events.find((event) => event.id === state.activeEventId) || state.events[0];
}

/**
 * Creates initial store state loaded from storage.
 */
export function loadInitialStoreState({ storage } = {}) {
  const events = loadEvents(storage);
  const activeEventId = getActiveEventId(events, storage);
  const active = events.find((event) => event.id === activeEventId) || events[0];
  return {
    events,
    activeEventId: active.id,
    expenses: active.expenses,
    currentMode: active.mode || getMode(storage),
    userName: getUserName(storage),
    categoriaSeleccionada: "Insumos",
    tipoEventoSeleccionado: "Asado",
    resultadoActual: null,
    editingExpenseIndex: null,
    nameFilter: "",
    filterPanelOpen: false,
    activityQuery: "",
    activeView: "inicio",
    statsScope: "all",
    selectedStatsCategory: "",
    statsVacasSort: "default",
    hasPendingChanges: false,
    paidTransfers: new Set(active.paidTransfers ?? []),
  };
}

/**
 * Minimal observable store replacing scattered mutable globals.
 */
export function createStore(initialState = {}) {
  let state = { ...initialState };
  const listeners = new Set();

  function getState() {
    return state;
  }

  function getActiveEvent() {
    return selectActiveEvent(state);
  }

  function setState(partialOrUpdater) {
    const prevState = state;
    const patch =
      typeof partialOrUpdater === "function" ? partialOrUpdater(prevState) : partialOrUpdater;
    if (!patch || typeof patch !== "object") {
      return state;
    }
    state = { ...prevState, ...patch };
    for (const listener of [...listeners]) {
      listener(state, prevState);
    }
    return state;
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      return () => {};
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    getState,
    getActiveEvent,
    setState,
    subscribe,
  };
}

/**
 * Syncs current store fields into the active event and persists to storage.
 */
export function persistStoreState(store, { storage, onStorageWarning, onStorageOk } = {}) {
  const state = store.getState();
  const active = selectActiveEvent(state);
  if (active) {
    active.expenses = state.expenses;
    active.mode = state.currentMode;
    active.paidTransfers = [...(state.paidTransfers ?? [])];
  }
  const saved = saveEvents(state.events, state.activeEventId, storage);
  if (!saved || hasStorageWarning()) {
    onStorageWarning?.();
  } else {
    onStorageOk?.();
  }
  return saved;
}
