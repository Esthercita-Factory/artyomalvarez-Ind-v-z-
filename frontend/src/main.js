import { copyText } from "./core/clipboard.js";
import { formatMoney } from "./core/format.js";
import { generateId } from "./core/id.js";
import { canonicalName, normalizeDisplayName } from "./core/names.js";
import { hasStorageWarning, setStoredMode, setUserName } from "./core/storage.js";
import { createStore, loadInitialStoreState, persistStoreState } from "./core/store.js";
import { createToastController, prefersReducedMotion } from "./core/toast.js";
import { getAlias, setAlias } from "./domain/aliases.js";
import { addNonBuyerNames, applyRenameAutoGuest, buildAutoGuests } from "./domain/guests.js";
import { computeCategoryBreakdown, computeStatsSummary, computeTopPayers } from "./domain/selectors.js";
import { initBackup } from "./features/backup/backup.controller.js";
import { initSettlement } from "./features/settlement/settlement.controller.js";
import { renderCalcPreview } from "./features/settlement/settlement.view.js";
import {
  renderActivityView,
  renderDashboard,
  renderEvents,
  renderExpenses,
  renderStatsView,
  renderSummary,
  renderVacaSwitcher,
  updateProfilePreview,
} from "./render.js";

const $ = (selector) => document.querySelector(selector);

const store = createStore(loadInitialStoreState());
const toast = createToastController($);
const showToast = (message, options) => toast.showToast(message, options);

function activeEvent() {
  return store.getActiveEvent();
}

function saveState() {
  return persistStoreState(store, {
    onStorageWarning: () => toast.showStorageWarning(),
    onStorageOk: () => toast.resetStorageWarning(),
  });
}

function syncCategoryPills() {
  const { categoriaSeleccionada } = store.getState();
  document.querySelectorAll("#categoryPills .pill").forEach((pill) => {
    const active = pill.dataset.value === categoriaSeleccionada;
    pill.classList.toggle("active", active);
    pill.setAttribute("aria-pressed", String(active));
  });
}

function syncEventTypePills() {
  const { tipoEventoSeleccionado } = store.getState();
  document.querySelectorAll("#eventTypePills .event-type").forEach((button) => {
    const active = button.dataset.type === tipoEventoSeleccionado;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function syncMobileHeader() {
  const topbar = $(".mobile-topbar");
  const subbar = $("#mobileSubbar");
  if (!topbar || !subbar) return;

  const { activeView, currentMode } = store.getState();
  if (activeView === "inicio") {
    topbar.hidden = false;
    subbar.hidden = true;
    return;
  }

  topbar.hidden = true;
  subbar.hidden = false;

  const titleEl = $("#mobileSubbarTitle");
  const subtitleEl = $("#mobileSubbarSubtitle");
  const switchBtn = $("#btnMobileSwitchVaca");

  if (activeView === "vacas") {
    if (titleEl) titleEl.textContent = "Mis vacas";
    if (subtitleEl) {
      subtitleEl.textContent = currentMode === "simple" ? "Modo Simple" : "Modo Vaca Masiva";
    }
    if (switchBtn) switchBtn.hidden = false;
  } else if (activeView === "actividad") {
    if (titleEl) titleEl.textContent = "Actividad";
    if (subtitleEl) subtitleEl.textContent = "Historial de movimientos";
    if (switchBtn) switchBtn.hidden = true;
  } else if (activeView === "estadisticas") {
    if (titleEl) titleEl.textContent = "Estadísticas y perfil";
    if (subtitleEl) subtitleEl.textContent = "Desglose y respaldos";
    if (switchBtn) switchBtn.hidden = true;
  }
}

function redrawDashboard() {
  const { events, activeEventId, userName } = store.getState();
  renderDashboard({ $, events, activeEventId, userName });
}

function redrawExpenses() {
  const {
    events,
    activeEventId,
    expenses,
    nameFilter,
    filterPanelOpen,
    editingExpenseIndex,
    hasPendingChanges,
  } = store.getState();
  renderVacaSwitcher({ $, events, activeEventId });
  renderExpenses({
    $,
    eventData: activeEvent(),
    expenses,
    nameFilter,
    filterPanelOpen,
    editingExpenseIndex,
  });
  renderCalcPreview({ $, expenses, hasPendingChanges });
}

function redrawActivity() {
  const { events, activityQuery } = store.getState();
  renderActivityView({ $, events, query: activityQuery });
}

function redrawStats() {
  const {
    events,
    activeEventId,
    userName,
    statsScope,
    selectedStatsCategory,
    statsVacasSort,
  } = store.getState();
  let effectiveScope = statsScope;
  if (effectiveScope !== "all" && !events.some((e) => e.id === effectiveScope)) {
    effectiveScope = "all";
    store.setState({ statsScope: "all" });
  }
  renderStatsView({
    $,
    events,
    activeEventId,
    userName,
    statsScope: effectiveScope,
    selectedCategory: selectedStatsCategory,
    vacasSort: statsVacasSort,
  });
}

function redrawEvents() {
  const { events, activeEventId } = store.getState();
  renderEvents({ $, events, activeEventId });
}

function redrawAll() {
  redrawDashboard();
  redrawExpenses();
  redrawActivity();
  redrawStats();
}

function setMode(mode, { persist = true } = {}) {
  const nextMode = mode === "simple" ? "simple" : "massive";
  store.setState({ currentMode: nextMode });
  if (persist) {
    const eventData = activeEvent();
    if (eventData) eventData.mode = nextMode;
    setStoredMode(nextMode);
    saveState();
  }
  document.body.dataset.mode = nextMode;

  const simpleMode = nextMode === "simple";
  $("#btnModoSimple").classList.toggle("active", simpleMode);
  $("#btnModoSimple").setAttribute("aria-pressed", String(simpleMode));
  $("#btnModoMasivo").classList.toggle("active", !simpleMode);
  $("#btnModoMasivo").setAttribute("aria-pressed", String(!simpleMode));
  $("#batchSection").hidden = simpleMode;
  $("#modeLabel").textContent = simpleMode ? "Modo Simple" : "Modo Vaca Masiva";
  $("#modeDescription").textContent = simpleMode
    ? "División rápida de gastos cotidianos. Agrega con monto $0 a quien no haya pagado."
    : "La vaca masiva es ideal para grupos donde muchos consumen y pocos pagan.";

  syncMobileHeader();
  redrawDashboard();
  redrawStats();
}

function setActiveView(viewName, { scroll = true } = {}) {
  const validViews = new Set(["inicio", "vacas", "actividad", "estadisticas"]);
  const nextView = validViews.has(viewName) ? viewName : "inicio";
  store.setState({ activeView: nextView });

  document.querySelectorAll("[data-view-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.viewPanel !== nextView;
  });

  document.querySelectorAll(".sidebar-link, .mobile-bottom-nav .navtab").forEach((btn) => {
    const isActive = btn.dataset.view === nextView;
    btn.classList.toggle("active", isActive);
    if (isActive) {
      btn.setAttribute("aria-current", "page");
    } else {
      btn.removeAttribute("aria-current");
    }
  });

  syncMobileHeader();

  if (nextView === "inicio") redrawDashboard();
  if (nextView === "vacas") redrawExpenses();
  if (nextView === "actividad") redrawActivity();
  if (nextView === "estadisticas") redrawStats();

  if (scroll) {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }
}

function resetNameFilter() {
  store.setState({ nameFilter: "", filterPanelOpen: false });
  const input = $("#inputFiltroNombre");
  if (input) input.value = "";
}

function startExpenseEditing(index) {
  const { expenses } = store.getState();
  const expense = expenses[index];
  if (!expense) return;

  store.setState({
    editingExpenseIndex: index,
    categoriaSeleccionada: expense.category,
  });
  $("#inputPaidBy").value = expense.paidBy;
  $("#inputDescription").value = expense.description;
  $("#inputAmount").value = expense.amount;
  $("#inputAlias").value = getAlias(activeEvent(), expense.paidBy);
  syncCategoryPills();
  $("#btnAgregarGastoTexto").textContent = "Guardar cambios";
  $("#btnCancelarEdicion").hidden = false;
  redrawExpenses();
  $("#expenseForm").scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "center",
  });
}

function finishExpenseEditing() {
  store.setState({ editingExpenseIndex: null });
  $("#btnAgregarGastoTexto").textContent = "Agregar gasto";
  $("#btnCancelarEdicion").hidden = true;
}

let settlement;

function handleRenameAutoGuest(oldName, rawNewName) {
  const state = store.getState();
  const eventData = activeEvent();
  const outcome = applyRenameAutoGuest(eventData, state.resultadoActual, oldName, rawNewName);
  if (!outcome.ok) {
    showToast(outcome.error);
    return;
  }

  const nextExpenses = [...eventData.expenses];
  eventData.expenses = nextExpenses;
  eventData.paidTransfers = [];
  store.setState({
    expenses: nextExpenses,
    paidTransfers: new Set(),
  });
  saveState();
  redrawAll();
  if (store.getState().resultadoActual) {
    settlement.redrawResults({ scroll: false });
  }
  showToast(`${outcome.autoGuest || "Invitado"} identificado como “${outcome.nextName}”.`);
}

settlement = initSettlement({
  $,
  store,
  toast,
  saveState,
  onRenameGuest: handleRenameAutoGuest,
});

initBackup({
  $,
  store,
  toast,
  saveState,
  invalidateResults: settlement.invalidateResults,
  onAfterImport: (importedActive) => {
    $("#expenseForm").reset();
    finishExpenseEditing();
    resetNameFilter();
    setMode(importedActive.mode || "massive", { persist: false });
    redrawEvents();
    redrawAll();
  },
});

store.subscribe((next, prev) => {
  if (next.expenses !== prev.expenses || next.hasPendingChanges !== prev.hasPendingChanges) {
    renderCalcPreview({
      $,
      expenses: next.expenses,
      hasPendingChanges: next.hasPendingChanges,
    });
  }
});

function selectEventById(eventId, { switchToWorkspace = true, closeDialog = false } = {}) {
  const { events } = store.getState();
  const target = events.find((item) => item.id === eventId);
  if (!target) return;

  store.setState({
    activeEventId: target.id,
    expenses: target.expenses,
  });
  settlement.invalidateResults({ markPending: false, clearPaidTransfers: false });
  store.setState({
    paidTransfers: new Set(target.paidTransfers ?? []),
    hasPendingChanges: false,
  });
  $("#expenseForm").reset();
  finishExpenseEditing();
  resetNameFilter();
  setMode(target.mode || "massive", { persist: false });
  saveState();
  redrawEvents();
  redrawAll();

  if (closeDialog) {
    $("#eventDialog").close();
  }
  if (switchToWorkspace) {
    setActiveView("vacas");
  }
}

function clearExpenses() {
  const { expenses } = store.getState();
  if (expenses.length === 0) {
    showToast("No hay gastos cargados para limpiar.");
    return;
  }

  if (!window.confirm("¿Seguro que deseas borrar todos los gastos del evento actual?")) return;

  const eventData = activeEvent();
  if (eventData) eventData.expenses = [];
  store.setState({ expenses: [] });
  settlement.invalidateResults();
  $("#expenseForm").reset();
  finishExpenseEditing();
  resetNameFilter();
  saveState();
  redrawAll();
  showToast("Gastos limpiados con éxito.");
}

function openEventDialog({ focusNewName = false } = {}) {
  redrawEvents();
  $("#eventDialog").showModal();
  if (focusNewName) {
    $("#eventName")?.focus();
  }
}

function openGuideDialog() {
  $("#guideDialog")?.showModal();
}

// Navegación principal (sidebar + barra inferior móvil + sub-header móvil)
document.querySelectorAll(".sidebar-link, .mobile-bottom-nav .navtab").forEach((btn) => {
  btn.addEventListener("click", () => {
    setActiveView(btn.dataset.view);
  });
});

$("#btnMobileBack")?.addEventListener("click", () => setActiveView("inicio"));
$("#btnMobileSwitchVaca")?.addEventListener("click", () => openEventDialog());

// Barra rápida para cambiar de vaca en "Mis vacas"
$("#vacaSwitcherBar")?.addEventListener("click", (event) => {
  const pill = event.target.closest(".vaca-switch-pill");
  if (!pill) return;

  if (pill.dataset.action === "new-vaca") {
    openEventDialog({ focusNewName: true });
    return;
  }

  const { activeEventId } = store.getState();
  if (pill.dataset.eventId && pill.dataset.eventId !== activeEventId) {
    selectEventById(pill.dataset.eventId, { switchToWorkspace: false });
  }
});

// Chips rápidos de pagador y monto
$("#quickPayerChipsRow")?.addEventListener("click", (event) => {
  const chip = event.target.closest(".quick-chip");
  if (!chip) return;

  const payer = chip.dataset.payer;
  $("#inputPaidBy").value = payer;
  const savedAlias = getAlias(activeEvent(), payer);
  if (savedAlias) {
    $("#inputAlias").value = savedAlias;
  }
  if (!$("#inputDescription").value.trim()) {
    $("#inputDescription").focus();
  } else {
    $("#inputAmount").focus();
  }
});

$("#quickAmountChips")?.addEventListener("click", (event) => {
  const chip = event.target.closest(".quick-chip");
  if (!chip) return;

  const amountInput = $("#inputAmount");
  if (chip.dataset.set !== undefined) {
    amountInput.value = chip.dataset.set;
  } else if (chip.dataset.add !== undefined) {
    const current = Number(amountInput.value) || 0;
    const next = Math.round((current + Number(chip.dataset.add) + Number.EPSILON) * 100) / 100;
    amountInput.value = String(next);
  }
  amountInput.focus();
});

// Acciones del Dashboard (Inicio)
$("#btnHeroVerResumen")?.addEventListener("click", () => setActiveView("estadisticas"));
$("#btnQuickCrearVaca")?.addEventListener("click", () => openEventDialog({ focusNewName: true }));
$("#btnDashCrearVaca")?.addEventListener("click", () => openEventDialog({ focusNewName: true }));
$("#btnVerTodasVacas")?.addEventListener("click", () => openEventDialog());

$("#btnQuickAgregarGasto")?.addEventListener("click", () => {
  setActiveView("vacas");
  $("#inputPaidBy")?.focus();
});
$("#btnDashRegistrarGasto")?.addEventListener("click", () => {
  setActiveView("vacas");
  $("#inputPaidBy")?.focus();
});

$("#btnQuickParticipantes")?.addEventListener("click", () => {
  setActiveView("vacas");
  if (store.getState().currentMode !== "massive") {
    setMode("massive");
  }
  $("#batchSection")?.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "start",
  });
  $("#inputNoCompraron")?.focus();
});

// Clic en tarjetas de vacas (Dashboard y Estadísticas)
["#dashboardVacasGrid", "#statsVacasList"].forEach((selector) => {
  $(selector)?.addEventListener("click", (event) => {
    const card = event.target.closest(".vaca-card");
    if (!card) return;
    selectEventById(card.dataset.eventId, { switchToWorkspace: true });
  });
});

// Clic en filas de actividad (Dashboard y vista Actividad)
["#dashboardActivityList", "#activityFullList"].forEach((selector) => {
  $(selector)?.addEventListener("click", (event) => {
    const row = event.target.closest(".activity-row");
    if (!row) return;
    selectEventById(row.dataset.eventId, { switchToWorkspace: true });
  });
});

// Búsqueda en Actividad
$("#inputBuscarActividad")?.addEventListener("input", (event) => {
  store.setState({ activityQuery: event.target.value });
  redrawActivity();
});

// Perfil
$("#inputUserName")?.addEventListener("input", (event) => {
  updateProfilePreview({ $, name: event.target.value });
});

$("#profileForm")?.addEventListener("submit", (event) => {
  event.preventDefault();
  const nextUserName = normalizeDisplayName($("#inputUserName").value);
  store.setState({ userName: nextUserName });
  const saved = setUserName(nextUserName);
  redrawDashboard();
  updateProfilePreview({ $, name: nextUserName });
  if (!saved) {
    toast.showStorageWarning();
  } else {
    toast.resetStorageWarning();
    showToast(nextUserName ? `¡Hola, ${nextUserName}! Nombre guardado.` : "Nombre actualizado.");
  }
});

// Interactividad de Estadísticas
$("#statsScopeBar")?.addEventListener("click", (event) => {
  const pill = event.target.closest(".vaca-switch-pill");
  if (!pill || !pill.dataset.scope) return;
  store.setState({ statsScope: pill.dataset.scope, selectedStatsCategory: "" });
  redrawStats();
});

$("#statsCategoryList")?.addEventListener("click", (event) => {
  const row = event.target.closest(".category-stat-row");
  if (!row || !row.dataset.category) return;
  const cat = row.dataset.category;
  const { selectedStatsCategory } = store.getState();
  store.setState({ selectedStatsCategory: selectedStatsCategory === cat ? "" : cat });
  redrawStats();
});

$("#statsCategoryDetail")?.addEventListener("click", (event) => {
  const jumpBtn = event.target.closest("[data-filter-category]");
  if (jumpBtn) {
    const filterValue = jumpBtn.dataset.filterCategory;
    store.setState({ activityQuery: filterValue });
    const search = $("#inputBuscarActividad");
    if (search) search.value = filterValue;
    setActiveView("actividad");
    return;
  }

  const row = event.target.closest(".activity-row");
  if (row) {
    selectEventById(row.dataset.eventId, { switchToWorkspace: true });
  }
});

$("#statsTopPayersList")?.addEventListener("click", (event) => {
  const row = event.target.closest(".payer-stat-row");
  if (!row || !row.dataset.payer) return;
  const payer = row.dataset.payer;
  store.setState({ activityQuery: payer });
  const search = $("#inputBuscarActividad");
  if (search) search.value = payer;
  setActiveView("actividad");
});

$("#statsVacasSort")?.addEventListener("click", (event) => {
  const btn = event.target.closest(".sort-pill[data-sort]");
  if (!btn) return;
  store.setState({ statsVacasSort: btn.dataset.sort });
  redrawStats();
});

$("#btnStatsNuevaVaca")?.addEventListener("click", () => {
  openEventDialog({ focusNewName: true });
});

$("#btnCopyStatsSummary")?.addEventListener("click", async () => {
  const { statsScope, events } = store.getState();
  const scopedEvent = statsScope === "all" ? null : events.find((e) => e.id === statsScope);
  const scopedEvents = scopedEvent ? [scopedEvent] : events;
  const summary = computeStatsSummary(scopedEvents);
  const categories = computeCategoryBreakdown(scopedEvents);
  const topPayers = computeTopPayers(scopedEvents, 1);

  const lines = [
    `*Estadísticas InDivizia — ${scopedEvent ? scopedEvent.name : "Todas las vacas"}*`,
    `Total gastado: ${formatMoney(summary.totalSpent)}`,
    `Pagos registrados: ${summary.paidCount}`,
    `Promedio por gasto: ${formatMoney(summary.averageExpense)}`,
    `Participantes: ${summary.peopleCount}`,
  ];
  if (topPayers.length > 0) {
    lines.push(`Mayor aporte: ${topPayers[0].name} (${formatMoney(topPayers[0].total)})`);
  }
  if (categories.length > 0) {
    lines.push("");
    lines.push("Por categoría:");
    categories.forEach((cat) => {
      lines.push(`- ${cat.category}: ${formatMoney(cat.total)} (${cat.percent}%)`);
    });
  }

  try {
    await copyText(lines.join("\n"));
    showToast("Resumen de estadísticas copiado.");
  } catch {
    showToast("No se pudo copiar el resumen.");
  }
});

// Guía rápida
$("#btnVerGuia")?.addEventListener("click", openGuideDialog);
$("#btnStatsGuia")?.addEventListener("click", openGuideDialog);
$("#btnCerrarGuia")?.addEventListener("click", () => $("#guideDialog")?.close());
$("#btnOkGuia")?.addEventListener("click", () => $("#guideDialog")?.close());

// Workspace: categorías y modo
$("#categoryPills").addEventListener("click", (event) => {
  const pill = event.target.closest(".pill");
  if (!pill) return;

  store.setState({ categoriaSeleccionada: pill.dataset.value });
  syncCategoryPills();
});

$("#btnModoSimple").addEventListener("click", () => setMode("simple"));
$("#btnModoMasivo").addEventListener("click", () => setMode("massive"));

// Workspace: formulario de gastos
$("#expenseForm").addEventListener("submit", (event) => {
  event.preventDefault();

  const paidBy = normalizeDisplayName($("#inputPaidBy").value);
  const description = $("#inputDescription").value.trim();
  const rawAmount = $("#inputAmount").value;
  const amount = Number(rawAmount);
  const alias = $("#inputAlias").value.trim();

  if (!paidBy || rawAmount === "" || !Number.isFinite(amount) || amount < 0) {
    showToast("Completa quién pagó y un monto válido.");
    return;
  }

  if (Math.abs(Math.round(amount * 100) - amount * 100) > 1e-8) {
    showToast("El monto puede tener como máximo dos decimales.");
    return;
  }

  const { categoriaSeleccionada, editingExpenseIndex, expenses } = store.getState();
  const nextExpense = {
    paidBy,
    description: description || "Sin descripción",
    category: categoriaSeleccionada,
    amount: Math.round((amount + Number.EPSILON) * 100) / 100,
    createdAt: new Date().toISOString(),
  };

  let nextExpenses;
  if (editingExpenseIndex === null) {
    nextExpenses = [...expenses, nextExpense];
    if (alias) {
      setAlias(activeEvent(), paidBy, alias);
    }
  } else {
    const previous = expenses[editingExpenseIndex];
    nextExpense.createdAt = previous.createdAt || nextExpense.createdAt;
    if (previous.autoGuest) {
      nextExpense.autoGuest = previous.autoGuest;
      nextExpense.guestRenamed =
        Boolean(previous.guestRenamed) ||
        canonicalName(paidBy) !== canonicalName(previous.autoGuest);
    }
    nextExpenses = expenses.map((item, idx) =>
      idx === editingExpenseIndex ? nextExpense : item,
    );
    setAlias(activeEvent(), paidBy, alias);
  }

  store.setState({ expenses: nextExpenses });
  event.currentTarget.reset();
  finishExpenseEditing();
  $("#inputPaidBy").focus();
  settlement.invalidateResults();
  saveState();
  redrawAll();
});

$("#expensesList").addEventListener("click", (event) => {
  const guestButton = event.target.closest(".save-guest-name-btn");
  if (guestButton) {
    const row = guestButton.closest(".expense-item");
    const input = row?.querySelector(".guest-name-input");
    handleRenameAutoGuest(guestButton.dataset.person, input?.value ?? "");
    return;
  }

  const editButton = event.target.closest(".edit-expense-btn");
  if (editButton) {
    startExpenseEditing(Number(editButton.dataset.index));
    return;
  }

  const button = event.target.closest(".delete-btn");
  if (!button) return;

  const { expenses, activeEventId, editingExpenseIndex } = store.getState();
  const deletedIndex = Number(button.dataset.index);
  const deletedExpense = expenses[deletedIndex];
  const deletedEventId = activeEventId;
  const nextExpenses = expenses.filter((_, idx) => idx !== deletedIndex);

  store.setState({ expenses: nextExpenses });
  if (editingExpenseIndex !== null) {
    $("#expenseForm").reset();
    finishExpenseEditing();
  }
  settlement.invalidateResults();
  saveState();
  redrawAll();

  if (deletedExpense) {
    showToast(`Gasto de ${deletedExpense.paidBy} eliminado.`, {
      actionLabel: "Deshacer",
      duration: 5500,
      onAction: () => {
        const { events: currentEvents, activeEventId: currentActiveId } = store.getState();
        const targetEvent = currentEvents.find((item) => item.id === deletedEventId);
        if (!targetEvent) return;
        const insertAt = Math.min(deletedIndex, targetEvent.expenses.length);
        const restored = [...targetEvent.expenses];
        restored.splice(insertAt, 0, deletedExpense);
        targetEvent.expenses = restored;
        if (currentActiveId === deletedEventId) {
          store.setState({ expenses: restored });
        }
        saveState();
        redrawAll();
        showToast("Gasto restaurado.");
      },
    });
  }
});

$("#expensesList").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  const input = event.target.closest(".guest-name-input");
  if (!input) return;

  event.preventDefault();
  handleRenameAutoGuest(input.dataset.person, input.value);
});

$("#btnCancelarEdicion").addEventListener("click", () => {
  $("#expenseForm").reset();
  finishExpenseEditing();
  redrawExpenses();
});

// Batch / participantes sin gasto
$("#btnAgregarNoCompraron").addEventListener("click", () => {
  const nextExpenses = [...store.getState().expenses];
  const outcome = addNonBuyerNames(nextExpenses, $("#inputNoCompraron").value);
  if (outcome.emptyInput) {
    showToast("Pega al menos un nombre.");
    return;
  }

  const nowIso = new Date().toISOString();
  nextExpenses.slice(-outcome.addedCount).forEach((item) => {
    item.createdAt ??= nowIso;
  });

  $("#inputNoCompraron").value = "";
  if (outcome.addedCount > 0) {
    store.setState({ expenses: nextExpenses });
    settlement.invalidateResults();
  }
  saveState();
  redrawAll();
  showToast(
    outcome.addedCount > 0
      ? `${outcome.addedCount} ${outcome.addedCount === 1 ? "persona agregada" : "personas agregadas"}.`
      : "Esas personas ya estaban cargadas.",
  );
});

$("#btnLimpiarNombres").addEventListener("click", () => {
  $("#inputNoCompraron").value = "";
});

$("#btnPegarNombres").addEventListener("click", async () => {
  if (!navigator.clipboard?.readText) {
    $("#inputNoCompraron").focus();
    showToast("Pega los nombres manualmente en el cuadro (el portapapeles requiere HTTPS).");
    return;
  }
  try {
    $("#inputNoCompraron").value = await navigator.clipboard.readText();
  } catch {
    $("#inputNoCompraron").focus();
    showToast("El navegador no permitió leer el portapapeles.");
  }
});

function addGuestsByCount(cantidad) {
  if (Number.isNaN(cantidad) || cantidad <= 0 || cantidad > 500) {
    showToast("Ingresa una cantidad entre 1 y 500.");
    return;
  }

  const { expenses } = store.getState();
  const nowIso = new Date().toISOString();
  const newGuests = buildAutoGuests(expenses, cantidad).map((guest) => ({
    ...guest,
    createdAt: nowIso,
  }));
  const nextExpenses = [...expenses, ...newGuests];
  store.setState({ expenses: nextExpenses });

  settlement.invalidateResults();
  saveState();
  redrawAll();
  showToast(
    `${cantidad} ${cantidad === 1 ? "invitado agregado" : "invitados agregados"} en $0.`,
  );
}

$("#btnAgregarCantidad").addEventListener("click", () => {
  const input = $("#inputCantidadNoCompraron");
  const cantidad = parseInt(input.value, 10);
  if (!Number.isNaN(cantidad) && cantidad > 0 && cantidad <= 500) {
    input.value = "";
  }
  addGuestsByCount(cantidad);
});

$("#inputCantidadNoCompraron")?.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  const cantidad = parseInt(event.currentTarget.value, 10);
  if (!Number.isNaN(cantidad) && cantidad > 0 && cantidad <= 500) {
    event.currentTarget.value = "";
  }
  addGuestsByCount(cantidad);
});

$("#quickGuestPresets")?.addEventListener("click", (event) => {
  const button = event.target.closest(".guest-preset-btn");
  if (!button) return;
  addGuestsByCount(parseInt(button.dataset.count, 10));
});

$("#inputNoCompraron")?.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    $("#btnAgregarNoCompraron").click();
  }
});

// Filtro de nombres en gastos
$("#btnFiltrarNombres")?.addEventListener("click", () => {
  const { filterPanelOpen } = store.getState();
  const nextOpen = !filterPanelOpen;
  store.setState({ filterPanelOpen: nextOpen });
  redrawExpenses();
  if (nextOpen) {
    $("#inputFiltroNombre").focus();
  }
});

$("#inputFiltroNombre")?.addEventListener("input", (event) => {
  store.setState({ nameFilter: event.target.value });
  redrawExpenses();
});

$("#btnQuitarFiltro")?.addEventListener("click", () => {
  store.setState({ nameFilter: "" });
  $("#inputFiltroNombre").value = "";
  redrawExpenses();
});

$("#nameFilterChips")?.addEventListener("click", (event) => {
  const chip = event.target.closest(".name-chip");
  if (!chip) return;

  const selected = chip.dataset.name;
  const { nameFilter } = store.getState();
  if (canonicalName(nameFilter) === canonicalName(selected)) {
    store.setState({ nameFilter: "", filterPanelOpen: true });
    $("#inputFiltroNombre").value = "";
  } else {
    store.setState({ nameFilter: selected, filterPanelOpen: true });
    $("#inputFiltroNombre").value = selected;
  }

  redrawExpenses();
});

$("#btnLimpiarGastos")?.addEventListener("click", clearExpenses);
$("#btnReiniciar")?.addEventListener("click", clearExpenses);

// Gestión de eventos / vacas
$("#btnNuevoEvento").addEventListener("click", () => openEventDialog());
$("#btnCambiarEvento").addEventListener("click", () => openEventDialog());
$("#btnCerrarEventos").addEventListener("click", () => $("#eventDialog").close("cancel"));
$("#btnCancelarEventos").addEventListener("click", () => $("#eventDialog").close("cancel"));

$("#eventosList").addEventListener("click", (event) => {
  const { events, activeEventId } = store.getState();
  const renameButton = event.target.closest(".rename-event");
  if (renameButton) {
    const eventData = events.find((item) => item.id === renameButton.dataset.eventId);
    if (!eventData) return;

    const newName = window.prompt("Nuevo nombre de la vaca:", eventData.name)?.trim();
    if (!newName) return;

    eventData.name = newName;
    saveState();
    redrawEvents();
    redrawAll();
    renderSummary({ $, eventData: activeEvent(), expenses: store.getState().expenses });
    return;
  }

  const deleteButton = event.target.closest(".delete-event");
  if (deleteButton) {
    if (events.length === 1) {
      showToast("Debe existir al menos una vaca.");
      return;
    }

    const eventData = events.find((item) => item.id === deleteButton.dataset.eventId);
    if (!eventData || !window.confirm(`¿Deseas eliminar la vaca “${eventData.name}”?`)) return;

    const nextEvents = events.filter((item) => item.id !== eventData.id);
    store.setState({ events: nextEvents });
    if (activeEventId === eventData.id) {
      store.setState({
        activeEventId: nextEvents[0].id,
        expenses: nextEvents[0].expenses,
      });
      settlement.invalidateResults({ clearPaidTransfers: false });
      store.setState({ paidTransfers: new Set(nextEvents[0].paidTransfers ?? []) });
      $("#expenseForm").reset();
      finishExpenseEditing();
      resetNameFilter();
      setMode(nextEvents[0].mode || "massive", { persist: false });
    }

    saveState();
    redrawEvents();
    redrawAll();
    return;
  }

  const option = event.target.closest(".event-select");
  if (!option) return;

  selectEventById(option.dataset.eventId, { switchToWorkspace: true, closeDialog: true });
});

$("#eventTypePills").addEventListener("click", (event) => {
  const option = event.target.closest(".event-type");
  if (!option) return;

  store.setState({ tipoEventoSeleccionado: option.dataset.type });
  syncEventTypePills();
});

$("#eventDialogForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("#eventName").value.trim();
  const estimatedPeople = Number($("#eventPeople").value);

  if (!name) {
    showToast("Escribe el nombre de la nueva vaca.");
    return;
  }

  if (!Number.isInteger(estimatedPeople) || estimatedPeople < 2 || estimatedPeople > 500) {
    showToast("Ingresa entre 2 y 500 personas.");
    return;
  }

  const { events, tipoEventoSeleccionado } = store.getState();
  const newEvent = {
    id: generateId(),
    name,
    type: tipoEventoSeleccionado,
    mode: "massive",
    estimatedPeople,
    aliases: {},
    paidTransfers: [],
    expenses: [],
  };

  store.setState({
    events: [...events, newEvent],
    activeEventId: newEvent.id,
    expenses: newEvent.expenses,
  });
  settlement.invalidateResults();
  resetNameFilter();
  setMode("massive", { persist: false });
  saveState();
  redrawAll();
  $("#eventDialog").close();
  $("#eventName").value = "";
  setActiveView("vacas");
  showToast(`Vaca “${name}” creada.`);
});

// Inicialización
syncCategoryPills();
syncEventTypePills();
setMode(store.getState().currentMode, { persist: false });
redrawAll();
setActiveView("inicio", { scroll: false });
if (hasStorageWarning()) toast.showStorageWarning();
