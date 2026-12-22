import { calculateSplit } from "./api.js";
import {
  renderActivityView,
  renderCalcPreview,
  renderDashboard,
  renderEvents,
  renderExpenses,
  renderResults,
  renderStatsView,
  renderSummary,
  renderVacaSwitcher,
  updateProfilePreview,
} from "./render.js";
import {
  addNonBuyerNames,
  applyRenameAutoGuest,
  buildAutoGuests,
  computeCategoryBreakdown,
  computeStatsSummary,
  computeTopPayers,
  getAlias,
  setAlias,
} from "./state.js";
import {
  getActiveEventId,
  hasStorageWarning,
  getMode,
  getUserName,
  loadEvents,
  parseBackup,
  saveEvents,
  serializeBackup,
  setStoredMode,
  setUserName,
} from "./storage.js";
import {
  canonicalName,
  copyText,
  formatMoney,
  generateId,
  minMax,
  normalizeDisplayName,
  transferKey,
} from "./utils.js";

const $ = (selector) => document.querySelector(selector);

let categoriaSeleccionada = "Insumos";
let tipoEventoSeleccionado = "Asado";
let resultadoActual = null;
let editingExpenseIndex = null;
let nameFilter = "";
let filterPanelOpen = false;
let activityQuery = "";
let activeView = "inicio";
let statsScope = "all";
let selectedStatsCategory = "";
let statsVacasSort = "default";
let hasPendingChanges = false;
let paidTransfers = new Set();
let toastActionCallback = null;
let userName = getUserName();
let events = loadEvents();
let activeEventId = getActiveEventId(events);
let currentMode = activeEvent().mode || getMode();
let expenses = activeEvent().expenses;
paidTransfers = new Set(activeEvent().paidTransfers ?? []);
let storageWarningShown = false;

function activeEvent() {
  return events.find((event) => event.id === activeEventId) ?? events[0];
}

function saveState() {
  activeEvent().expenses = expenses;
  activeEvent().mode = currentMode;
  activeEvent().paidTransfers = [...paidTransfers];
  const saved = saveEvents(events, activeEventId);
  if (!saved) {
    showStorageWarning();
  } else {
    storageWarningShown = false;
  }
  return saved;
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

function showToast(message, { actionLabel = "", onAction = null, duration = 3400 } = {}) {
  const toast = $("#toast");
  const textEl = $("#toastText");
  const actionBtn = $("#toastAction");
  if (textEl) {
    textEl.textContent = message;
  } else {
    toast.textContent = message;
  }
  toastActionCallback = typeof onAction === "function" ? onAction : null;
  if (actionBtn) {
    actionBtn.hidden = !toastActionCallback || !actionLabel;
    actionBtn.textContent = actionLabel || "Deshacer";
  }
  toast.classList.add("visible");
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => {
    toast.classList.remove("visible");
    toastActionCallback = null;
    if (actionBtn) actionBtn.hidden = true;
  }, duration);
}

function showStorageWarning() {
  if (storageWarningShown) return;
  showToast("No se pudo guardar en este navegador. Exporta un respaldo para no perder los cambios.", {
    duration: 7000,
  });
  storageWarningShown = true;
}

function syncCategoryPills() {
  document.querySelectorAll("#categoryPills .pill").forEach((pill) => {
    const active = pill.dataset.value === categoriaSeleccionada;
    pill.classList.toggle("active", active);
    pill.setAttribute("aria-pressed", String(active));
  });
}

function syncEventTypePills() {
  document.querySelectorAll("#eventTypePills .event-type").forEach((button) => {
    const active = button.dataset.type === tipoEventoSeleccionado;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function setMode(mode, { persist = true } = {}) {
  currentMode = mode === "simple" ? "simple" : "massive";
  if (persist) {
    activeEvent().mode = currentMode;
    setStoredMode(currentMode);
    saveState();
  }
  document.body.dataset.mode = currentMode;

  const simpleMode = currentMode === "simple";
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

function syncMobileHeader() {
  const topbar = $(".mobile-topbar");
  const subbar = $("#mobileSubbar");
  if (!topbar || !subbar) return;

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
    if (subtitleEl) subtitleEl.textContent = currentMode === "simple" ? "Modo Simple" : "Modo Vaca Masiva";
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

function setActiveView(viewName, { scroll = true } = {}) {
  const validViews = new Set(["inicio", "vacas", "actividad", "estadisticas"]);
  activeView = validViews.has(viewName) ? viewName : "inicio";

  document.querySelectorAll("[data-view-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.viewPanel !== activeView;
  });

  document.querySelectorAll(".sidebar-link, .mobile-bottom-nav .navtab").forEach((btn) => {
    const isActive = btn.dataset.view === activeView;
    btn.classList.toggle("active", isActive);
    if (isActive) {
      btn.setAttribute("aria-current", "page");
    } else {
      btn.removeAttribute("aria-current");
    }
  });

  syncMobileHeader();

  if (activeView === "inicio") redrawDashboard();
  if (activeView === "vacas") redrawExpenses();
  if (activeView === "actividad") redrawActivity();
  if (activeView === "estadisticas") redrawStats();

  if (scroll) {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }
}

function resetNameFilter() {
  nameFilter = "";
  filterPanelOpen = false;
  const input = $("#inputFiltroNombre");
  if (input) input.value = "";
}

function redrawDashboard() {
  renderDashboard({ $, events, activeEventId, userName });
}

function redrawExpenses() {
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
  renderActivityView({ $, events, query: activityQuery });
}

function redrawStats() {
  if (statsScope !== "all" && !events.some((e) => e.id === statsScope)) {
    statsScope = "all";
  }
  renderStatsView({
    $,
    events,
    activeEventId,
    userName,
    statsScope,
    selectedCategory: selectedStatsCategory,
    vacasSort: statsVacasSort,
  });
}

function redrawEvents() {
  renderEvents({ $, events, activeEventId });
}

function redrawAll() {
  redrawDashboard();
  redrawExpenses();
  redrawActivity();
  redrawStats();
}

function redrawResults({ scroll = true } = {}) {
  if (!resultadoActual) return;
  renderResults({
    $,
    eventData: activeEvent(),
    expenses,
    result: resultadoActual,
    paidTransfers,
    scroll,
  });
}

function clearQuotas({
  confirm = true,
  silent = false,
  markPending = false,
  clearPaidTransfers = true,
} = {}) {
  const hadResults = Boolean(resultadoActual) || !$("#resultados").hidden;
  if (hadResults && confirm && !window.confirm("¿Deseas limpiar las cuotas y transferencias?")) return;

  if (clearPaidTransfers) {
    paidTransfers = new Set();
    activeEvent().paidTransfers = [];
    saveState();
  }

  if (!hadResults) {
    if (!silent) showToast("No hay cuotas calculadas para limpiar.");
    return;
  }

  resultadoActual = null;
  hasPendingChanges = markPending && hadResults;
  $("#resultados").hidden = true;
  $("#balancesList").replaceChildren();
  $("#transfersList").replaceChildren();
  const progressEl = $("#transfersProgress");
  if (progressEl) {
    progressEl.hidden = true;
    progressEl.textContent = "";
  }
  $("#totalGastado").textContent = "$ 0,00";
  $("#cantidadPersonas").textContent = "0";
  $("#cuotaJusta").textContent = "$ 0,00";
  $("#cantidadPagos").textContent = "0 pagos";
  $("#checkFinal").textContent = "";
  const hint = $("#balancesHint");
  if (hint) {
    hint.hidden = true;
    hint.textContent = "";
  }

  if (!silent) showToast("Cuotas limpiadas. Los gastos siguen cargados.");
}

function invalidateResults({ markPending = true, clearPaidTransfers = true } = {}) {
  clearQuotas({ confirm: false, silent: true, markPending, clearPaidTransfers });
}

function selectEventById(eventId, { switchToWorkspace = true, closeDialog = false } = {}) {
  const target = events.find((item) => item.id === eventId);
  if (!target) return;

  activeEventId = target.id;
  expenses = target.expenses;
  invalidateResults({ markPending: false, clearPaidTransfers: false });
  paidTransfers = new Set(target.paidTransfers ?? []);
  hasPendingChanges = false;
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

function startExpenseEditing(index) {
  const expense = expenses[index];
  if (!expense) return;

  editingExpenseIndex = index;
  $("#inputPaidBy").value = expense.paidBy;
  $("#inputDescription").value = expense.description;
  $("#inputAmount").value = expense.amount;
  $("#inputAlias").value = getAlias(activeEvent(), expense.paidBy);
  categoriaSeleccionada = expense.category;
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
  editingExpenseIndex = null;
  $("#btnAgregarGastoTexto").textContent = "Agregar gasto";
  $("#btnCancelarEdicion").hidden = true;
}

function handleRenameAutoGuest(oldName, rawNewName) {
  const outcome = applyRenameAutoGuest(activeEvent(), resultadoActual, oldName, rawNewName);
  if (!outcome.ok) {
    showToast(outcome.error);
    return;
  }

  paidTransfers = new Set();
  activeEvent().paidTransfers = [];
  saveState();
  redrawAll();
  if (resultadoActual) redrawResults({ scroll: false });
  showToast(`${outcome.autoGuest || "Invitado"} identificado como “${outcome.nextName}”.`);
}

function clearExpenses() {
  if (expenses.length === 0) {
    showToast("No hay gastos cargados para limpiar.");
    return;
  }

  if (!window.confirm("¿Seguro que deseas borrar todos los gastos del evento actual?")) return;

  expenses = [];
  activeEvent().expenses = expenses;
  invalidateResults();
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

function exportBackupFile() {
  try {
    const json = serializeBackup(events, activeEventId);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement("a");
    link.href = url;
    link.download = `indivizia-backup-${dateStamp}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("Respaldo JSON descargado.");
  } catch (error) {
    console.error(error);
    showToast("No se pudo exportar el respaldo.");
  }
}

// Navegación principal (sidebar + barra inferior móvil + sub-header móvil)
document.querySelectorAll(".sidebar-link, .mobile-bottom-nav .navtab").forEach((btn) => {
  btn.addEventListener("click", () => {
    setActiveView(btn.dataset.view);
  });
});

$("#btnMobileBack")?.addEventListener("click", () => setActiveView("inicio"));
$("#btnMobileSwitchVaca")?.addEventListener("click", () => openEventDialog());

$("#toastAction")?.addEventListener("click", () => {
  const cb = toastActionCallback;
  toastActionCallback = null;
  window.clearTimeout(showToast.timeout);
  $("#toast").classList.remove("visible");
  $("#toastAction").hidden = true;
  if (typeof cb === "function") cb();
});

// Barra rápida para cambiar de vaca en "Mis vacas"
$("#vacaSwitcherBar")?.addEventListener("click", (event) => {
  const pill = event.target.closest(".vaca-switch-pill");
  if (!pill) return;

  if (pill.dataset.action === "new-vaca") {
    openEventDialog({ focusNewName: true });
    return;
  }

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
  if (currentMode !== "massive") {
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
  activityQuery = event.target.value;
  redrawActivity();
});

// Perfil
$("#inputUserName")?.addEventListener("input", (event) => {
  updateProfilePreview({ $, name: event.target.value });
});

$("#profileForm")?.addEventListener("submit", (event) => {
  event.preventDefault();
  userName = normalizeDisplayName($("#inputUserName").value);
  const saved = setUserName(userName);
  redrawDashboard();
  updateProfilePreview({ $, name: userName });
  if (!saved) {
    showStorageWarning();
  } else {
    storageWarningShown = false;
    showToast(userName ? `¡Hola, ${userName}! Nombre guardado.` : "Nombre actualizado.");
  }
});

// Interactividad de Estadísticas
$("#statsScopeBar")?.addEventListener("click", (event) => {
  const pill = event.target.closest(".vaca-switch-pill");
  if (!pill || !pill.dataset.scope) return;
  statsScope = pill.dataset.scope;
  selectedStatsCategory = "";
  redrawStats();
});

$("#statsCategoryList")?.addEventListener("click", (event) => {
  const row = event.target.closest(".category-stat-row");
  if (!row || !row.dataset.category) return;
  const cat = row.dataset.category;
  selectedStatsCategory = selectedStatsCategory === cat ? "" : cat;
  redrawStats();
});

$("#statsCategoryDetail")?.addEventListener("click", (event) => {
  const jumpBtn = event.target.closest("[data-filter-category]");
  if (jumpBtn) {
    activityQuery = jumpBtn.dataset.filterCategory;
    const search = $("#inputBuscarActividad");
    if (search) search.value = activityQuery;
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
  activityQuery = row.dataset.payer;
  const search = $("#inputBuscarActividad");
  if (search) search.value = activityQuery;
  setActiveView("actividad");
});

$("#statsVacasSort")?.addEventListener("click", (event) => {
  const btn = event.target.closest(".sort-pill[data-sort]");
  if (!btn) return;
  statsVacasSort = btn.dataset.sort;
  redrawStats();
});

$("#btnStatsNuevaVaca")?.addEventListener("click", () => {
  openEventDialog({ focusNewName: true });
});

$("#btnCopyStatsSummary")?.addEventListener("click", async () => {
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

  categoriaSeleccionada = pill.dataset.value;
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

  const nextExpense = {
    paidBy,
    description: description || "Sin descripción",
    category: categoriaSeleccionada,
    amount: Math.round((amount + Number.EPSILON) * 100) / 100,
    createdAt: new Date().toISOString(),
  };

  if (editingExpenseIndex === null) {
    expenses.push(nextExpense);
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
    expenses[editingExpenseIndex] = nextExpense;
    setAlias(activeEvent(), paidBy, alias);
  }

  event.currentTarget.reset();
  finishExpenseEditing();
  $("#inputPaidBy").focus();
  invalidateResults();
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

  const deletedIndex = Number(button.dataset.index);
  const deletedExpense = expenses[deletedIndex];
  const deletedEventId = activeEventId;
  expenses.splice(deletedIndex, 1);
  if (editingExpenseIndex !== null) {
    $("#expenseForm").reset();
    finishExpenseEditing();
  }
  invalidateResults();
  saveState();
  redrawAll();

  if (deletedExpense) {
    showToast(`Gasto de ${deletedExpense.paidBy} eliminado.`, {
      actionLabel: "Deshacer",
      duration: 5500,
      onAction: () => {
        const targetEvent = events.find((item) => item.id === deletedEventId);
        if (!targetEvent) return;
        const insertAt = Math.min(deletedIndex, targetEvent.expenses.length);
        targetEvent.expenses.splice(insertAt, 0, deletedExpense);
        if (activeEventId === deletedEventId) {
          expenses = targetEvent.expenses;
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
  const outcome = addNonBuyerNames(expenses, $("#inputNoCompraron").value);
  if (outcome.emptyInput) {
    showToast("Pega al menos un nombre.");
    return;
  }

  const nowIso = new Date().toISOString();
  expenses.slice(-outcome.addedCount).forEach((item) => {
    item.createdAt ??= nowIso;
  });

  $("#inputNoCompraron").value = "";
  if (outcome.addedCount > 0) invalidateResults();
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

  const nowIso = new Date().toISOString();
  const newGuests = buildAutoGuests(expenses, cantidad).map((guest) => ({
    ...guest,
    createdAt: nowIso,
  }));
  expenses.push(...newGuests);

  invalidateResults();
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

// Calcular liquidación
$("#btnCalcular").addEventListener("click", async () => {
  if (expenses.length === 0) {
    showToast("Agrega al menos un gasto primero.");
    return;
  }

  const button = $("#btnCalcular");
  button.disabled = true;
  $("#btnCalcularTexto").textContent = "Calculando...";

  try {
    const result = await calculateSplit(expenses);
    resultadoActual = result;
    const validTransferKeys = new Set(result.transfers.map(transferKey));
    paidTransfers = new Set(
      (activeEvent().paidTransfers ?? []).filter((key) => validTransferKeys.has(key)),
    );
    hasPendingChanges = false;
    saveState();
    renderCalcPreview({ $, expenses, hasPendingChanges });
    redrawResults({ scroll: true });
  } catch (error) {
    console.error(error);
    const message =
      error instanceof TypeError
        ? "No se pudo conectar con el servidor. Verifica que el backend esté ejecutándose."
        : error.message;
    showToast(`No se pudo calcular: ${message}`);
  } finally {
    button.disabled = false;
    $("#btnCalcularTexto").textContent = "Calcular la vaca";
  }
});

$("#balancesList").addEventListener("click", (event) => {
  const button = event.target.closest(".save-guest-name-btn");
  if (!button) return;

  const row = button.closest(".balance-item");
  const input = row?.querySelector(".guest-name-input");
  handleRenameAutoGuest(button.dataset.person, input?.value ?? "");
});

$("#balancesList").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  const input = event.target.closest(".guest-name-input");
  if (!input) return;

  event.preventDefault();
  handleRenameAutoGuest(input.dataset.person, input.value);
});

$("#transfersList").addEventListener("click", async (event) => {
  const paidButton = event.target.closest(".transfer-paid-btn");
  if (paidButton) {
    const key = paidButton.dataset.transferKey;
    if (paidTransfers.has(key)) {
      paidTransfers.delete(key);
    } else {
      paidTransfers.add(key);
      if (resultadoActual && paidTransfers.size === resultadoActual.transfers.length) {
        showToast("¡Listo! Todas las transferencias quedaron marcadas como pagadas.");
      }
    }
    activeEvent().paidTransfers = [...paidTransfers];
    saveState();
    redrawResults({ scroll: false });
    return;
  }

  const aliasButton = event.target.closest(".save-alias-btn");
  if (aliasButton) {
    const row = aliasButton.closest(".transfer-item");
    const input = row.querySelector(".alias-input");
    setAlias(activeEvent(), aliasButton.dataset.person, input.value);
    saveState();
    aliasButton.textContent = "Guardado";
    window.setTimeout(() => {
      aliasButton.textContent = "Guardar llave";
    }, 1500);
    return;
  }

  const button = event.target.closest(".copy-btn");
  if (!button) return;

  try {
    const recipient = button.dataset.recipient;
    const alias = getAlias(activeEvent(), recipient);
    const text = `${button.dataset.from} le transfiere ${button.dataset.amount} a ${recipient}${
      alias ? `. Llave o cuenta: ${alias}` : ""
    }`;
    await copyText(text);
    button.textContent = "¡Copiado!";
    window.setTimeout(() => {
      button.textContent = "Copiar detalle";
    }, 1500);
  } catch {
    showToast("No se pudo copiar el detalle.");
  }
});

$("#btnWhatsapp").addEventListener("click", () => {
  if (!resultadoActual) return;

  const lines = ["*Resumen InDivizia*"];
  const { min: minimumShare, max: maximumShare } = minMax(
    resultadoActual.people.map((person) => person.fairShare),
  );
  lines.push(`Total: ${formatMoney(resultadoActual.total)}`);
  lines.push(
    minimumShare === maximumShare
      ? `Cuota: ${formatMoney(minimumShare)} por persona`
      : `Cuotas: entre ${formatMoney(minimumShare)} y ${formatMoney(maximumShare)}`,
  );
  lines.push("");
  resultadoActual.transfers.forEach((transfer) => {
    const alias = getAlias(activeEvent(), transfer.to);
    lines.push(
      `${transfer.from} le transfiere ${formatMoney(transfer.amount)} a ${transfer.to}${
        alias ? ` (llave/cuenta: ${alias})` : ""
      }`,
    );
  });

  window.open(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener");
});

$("#btnLimpiarCuotas")?.addEventListener("click", () => clearQuotas());

$("#btnFiltrarNombres")?.addEventListener("click", () => {
  filterPanelOpen = !filterPanelOpen;
  redrawExpenses();
  if (filterPanelOpen) {
    $("#inputFiltroNombre").focus();
  }
});

$("#inputFiltroNombre")?.addEventListener("input", (event) => {
  nameFilter = event.target.value;
  redrawExpenses();
});

$("#btnQuitarFiltro")?.addEventListener("click", () => {
  nameFilter = "";
  $("#inputFiltroNombre").value = "";
  redrawExpenses();
});

$("#nameFilterChips")?.addEventListener("click", (event) => {
  const chip = event.target.closest(".name-chip");
  if (!chip) return;

  const selected = chip.dataset.name;
  if (canonicalName(nameFilter) === canonicalName(selected)) {
    nameFilter = "";
    $("#inputFiltroNombre").value = "";
  } else {
    nameFilter = selected;
    $("#inputFiltroNombre").value = selected;
  }

  filterPanelOpen = true;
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
    renderSummary({ $, eventData: activeEvent(), expenses });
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

    events = events.filter((item) => item.id !== eventData.id);
    if (activeEventId === eventData.id) {
      activeEventId = events[0].id;
      expenses = events[0].expenses;
      invalidateResults({ clearPaidTransfers: false });
      paidTransfers = new Set(events[0].paidTransfers ?? []);
      $("#expenseForm").reset();
      finishExpenseEditing();
      resetNameFilter();
      setMode(events[0].mode || "massive", { persist: false });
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

  tipoEventoSeleccionado = option.dataset.type;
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

  events.push(newEvent);
  activeEventId = newEvent.id;
  expenses = newEvent.expenses;
  invalidateResults();
  resetNameFilter();
  setMode("massive", { persist: false });
  saveState();
  redrawAll();
  $("#eventDialog").close();
  $("#eventName").value = "";
  setActiveView("vacas");
  showToast(`Vaca “${name}” creada.`);
});

// Exportar / Importar JSON
$("#btnExportarEventos")?.addEventListener("click", exportBackupFile);
$("#btnStatsExportar")?.addEventListener("click", exportBackupFile);

$("#btnImportarEventos")?.addEventListener("click", () => {
  $("#inputImportarEventos")?.click();
});
$("#btnStatsImportar")?.addEventListener("click", () => {
  $("#inputImportarEventos")?.click();
});

$("#inputImportarEventos")?.addEventListener("change", async (event) => {
  const input = event.currentTarget;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;

  try {
    const text = await file.text();
    const backup = parseBackup(text);
    const confirmed = window.confirm(
      `Se reemplazarán las vacas actuales por ${backup.events.length} ${
        backup.events.length === 1 ? "vaca" : "vacas"
      } del archivo. ¿Continuar?`,
    );
    if (!confirmed) return;

    events = backup.events;
    activeEventId = backup.activeEventId;
    statsScope = "all";
    selectedStatsCategory = "";
    expenses = activeEvent().expenses;
    invalidateResults({ clearPaidTransfers: false });
    paidTransfers = new Set(activeEvent().paidTransfers ?? []);
    $("#expenseForm").reset();
    finishExpenseEditing();
    resetNameFilter();
    setMode(activeEvent().mode || "massive", { persist: false });
    saveState();
    redrawEvents();
    redrawAll();
    if ($("#eventDialog").open) $("#eventDialog").close();
    showToast(`Importadas ${events.length} ${events.length === 1 ? "vaca" : "vacas"}.`);
  } catch (error) {
    showToast(error.message || "No se pudo importar el archivo.");
  }
});

// Inicialización
syncCategoryPills();
syncEventTypePills();
setMode(currentMode, { persist: false });
redrawAll();
setActiveView("inicio", { scroll: false });
if (hasStorageWarning()) showStorageWarning();
