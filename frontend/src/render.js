import {
  CATEGORY_TONES,
  createActivityRow,
  createCategoryStatRow,
  createElement,
  createEmptyState,
  createKpiCard,
  createMiniKpiCard,
  createTopPayerRow,
  createVacaCard,
} from "./components.js";
import { createIcon } from "./icons.js";
import {
  computeCategoryBreakdown,
  computeDashboardMetrics,
  computeStatsSummary,
  computeTopPayers,
  computeVacaCardData,
  filterExpenses,
  getAlias,
  getCategoryExpenses,
  getPendingAutoGuestLabel,
  getPeopleSummary,
  getRecentActivity,
  isPendingAutoGuest,
  uniquePeopleNames,
} from "./state.js";
import {
  autoGuestHue,
  canonicalName,
  formatMoney,
  iconosCategoria,
  initials,
  minMax,
} from "./utils.js";

export { createElement };

function appendGroupTitle(container, title) {
  container.append(createElement("p", "expense-group-title", title));
}

export function renderDashboard({ $, events, activeEventId, userName }) {
  const metrics = computeDashboardMetrics(events);

  const greetingEl = $("#greetingTitle");
  if (greetingEl) {
    greetingEl.textContent = userName ? `Hola, ${userName} 👋` : "¡Hola! 👋";
  }

  const statusText = $("#statusBadgeText");
  const statusPill = $("#statusPill");
  if (statusText && statusPill) {
    if (metrics.pendingDebtors === 0) {
      statusText.textContent = "Todo bajo control";
      statusPill.classList.remove("is-pending");
    } else {
      statusText.textContent = `${metrics.pendingDebtors} ${
        metrics.pendingDebtors === 1 ? "persona pendiente" : "personas pendientes"
      }`;
      statusPill.classList.add("is-pending");
    }
  }

  const heroAmount = $("#heroTotalGastado");
  if (heroAmount) {
    heroAmount.textContent = formatMoney(metrics.totalSpent);
  }
  const heroVacas = $("#heroVacasResumen");
  if (heroVacas) {
    heroVacas.textContent = `En ${metrics.vacasCount} ${
      metrics.vacasCount === 1 ? "vaca activa" : "vacas activas"
    }`;
  }

  const kpiGrid = $("#dashboardKpiGrid");
  if (kpiGrid) {
    kpiGrid.replaceChildren(
      createKpiCard({
        iconName: "dollar",
        tone: "brand",
        label: "Total de gastos",
        value: formatMoney(metrics.totalSpent),
        sublabel: `${metrics.expenseCount} ${metrics.expenseCount === 1 ? "gasto registrado" : "gastos registrados"}`,
        sublabelIcon: "arrow_up_right",
      }),
      createKpiCard({
        iconName: "user",
        tone: "mint",
        label: "Personas activas",
        value: String(metrics.totalPeople),
        sublabel: `En ${metrics.vacasCount} ${metrics.vacasCount === 1 ? "vaca" : "vacas"}`,
      }),
      createKpiCard({
        iconName: "arrow_up_right",
        tone: "amber",
        label: "Por cobrar",
        value: formatMoney(metrics.pendingToCollect),
        sublabel: `${metrics.pendingDebtors} ${
          metrics.pendingDebtors === 1 ? "persona pendiente" : "personas pendientes"
        }`,
      }),
    );
  }

  const vacasGrid = $("#dashboardVacasGrid");
  if (vacasGrid) {
    vacasGrid.replaceChildren();
    events.forEach((eventData) => {
      const cardData = computeVacaCardData(eventData);
      vacasGrid.append(createVacaCard(cardData, { isActive: eventData.id === activeEventId }));
    });
  }

  const activityList = $("#dashboardActivityList");
  if (activityList) {
    activityList.replaceChildren();
    const recent = getRecentActivity(events, { limit: 5, onlyPaid: true });
    if (recent.length === 0) {
      activityList.append(
        createEmptyState("Aún no hay gastos registrados. Crea una vaca o agrega tu primer gasto."),
      );
    } else {
      recent.forEach((item) => activityList.append(createActivityRow(item)));
    }
  }
}

export function renderActivityView({ $, events, query = "" }) {
  const container = $("#activityFullList");
  const countEl = $("#activityCount");
  if (!container) return;

  const items = getRecentActivity(events, { limit: 0, onlyPaid: false, query });
  if (countEl) {
    countEl.textContent = `${items.length} ${items.length === 1 ? "movimiento" : "movimientos"}`;
  }

  container.replaceChildren();
  if (items.length === 0) {
    container.append(
      createEmptyState(
        query.trim()
          ? `No hay movimientos que coincidan con “${query.trim()}”.`
          : "Todavía no hay movimientos registrados en tus vacas.",
      ),
    );
    return;
  }

  items.forEach((item) => container.append(createActivityRow(item)));
}

export function updateProfilePreview({ $, name }) {
  const avatar = $("#profileAvatar");
  const text = $("#profilePreviewText");
  const clean = String(name ?? "").trim();
  if (avatar) {
    avatar.textContent = clean ? initials(clean) : "👋";
  }
  if (text) {
    text.textContent = clean ? `Hola, ${clean} 👋` : "¡Hola! 👋";
  }
}

export function renderStatsView({
  $,
  events,
  activeEventId,
  userName,
  statsScope = "all",
  selectedCategory = "",
  vacasSort = "default",
}) {
  const scopeBar = $("#statsScopeBar");
  if (scopeBar) {
    scopeBar.replaceChildren();
    const allPill = createElement(
      "button",
      `vaca-switch-pill${statsScope === "all" ? " active" : ""}`,
      "Todas las vacas",
    );
    allPill.type = "button";
    allPill.dataset.scope = "all";
    allPill.setAttribute("aria-pressed", String(statsScope === "all"));
    scopeBar.append(allPill);

    events.forEach((eventData) => {
      const isSelected = statsScope === eventData.id;
      const total = eventData.expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
      const pill = createElement("button", `vaca-switch-pill${isSelected ? " active" : ""}`);
      pill.type = "button";
      pill.dataset.scope = eventData.id;
      pill.setAttribute("aria-pressed", String(isSelected));
      pill.append(
        createElement("span", "vaca-switch-name", eventData.name),
        createElement("span", "vaca-switch-total", formatMoney(total)),
      );
      scopeBar.append(pill);
    });
  }

  const scopedEvent = statsScope === "all" ? null : events.find((e) => e.id === statsScope);
  const scopedEvents = scopedEvent ? [scopedEvent] : events;

  const kpiStrip = $("#statsKpiStrip");
  if (kpiStrip) {
    const summary = computeStatsSummary(scopedEvents);
    kpiStrip.replaceChildren(
      createMiniKpiCard({
        label: "Total gastado",
        value: formatMoney(summary.totalSpent),
        sublabel: scopedEvent ? scopedEvent.name : `En ${events.length} ${events.length === 1 ? "vaca" : "vacas"}`,
        tone: "brand",
      }),
      createMiniKpiCard({
        label: "Promedio por gasto",
        value: formatMoney(summary.averageExpense),
        sublabel: `${summary.paidCount} ${summary.paidCount === 1 ? "gasto" : "gastos"} con monto`,
        tone: "indigo",
      }),
      createMiniKpiCard({
        label: "Gasto más alto",
        value: formatMoney(summary.highestExpense),
        sublabel: summary.highestPayer ? `Pagó ${summary.highestPayer}` : "Sin gastos",
        tone: "amber",
      }),
      createMiniKpiCard({
        label: "Participantes",
        value: String(summary.peopleCount),
        sublabel: `${summary.paidCount} ${summary.paidCount === 1 ? "pago registrado" : "pagos registrados"}`,
        tone: "mint",
      }),
    );
  }

  const subtitle = $("#statsCategorySubtitle");
  if (subtitle) {
    subtitle.textContent = scopedEvent
      ? `Desglose de “${scopedEvent.name}”. Toca una categoría para ver el detalle.`
      : "Acumulado en todas tus vacas. Toca una categoría para ver el detalle.";
  }

  const breakdown = computeCategoryBreakdown(scopedEvents);
  const stackedBar = $("#statsCategoryBar");
  if (stackedBar) {
    stackedBar.replaceChildren();
    stackedBar.hidden = breakdown.length === 0;
    breakdown.forEach((stat) => {
      const tone = CATEGORY_TONES[stat.category] ?? "brand";
      const seg = createElement("span", `stacked-segment tone-${tone}`);
      seg.style.width = `${Math.max(4, stat.percent)}%`;
      stackedBar.append(seg);
    });
  }

  const categoryList = $("#statsCategoryList");
  if (categoryList) {
    categoryList.replaceChildren();
    if (breakdown.length === 0) {
      categoryList.append(createEmptyState("Registra gastos para ver el desglose por categoría."));
    } else {
      breakdown.forEach((stat) =>
        categoryList.append(
          createCategoryStatRow(stat, { isSelected: stat.category === selectedCategory }),
        ),
      );
    }
  }

  const detailPanel = $("#statsCategoryDetail");
  if (detailPanel) {
    detailPanel.replaceChildren();
    const matches = selectedCategory ? getCategoryExpenses(scopedEvents, selectedCategory, 5) : [];
    if (!selectedCategory || matches.length === 0) {
      detailPanel.hidden = true;
    } else {
      detailPanel.hidden = false;
      const head = createElement("div", "category-detail-head");
      head.append(
        createElement("strong", "", `Gastos en ${selectedCategory}`),
      );
      const jumpBtn = createElement("button", "link-button category-jump-btn", "Ver en Actividad →");
      jumpBtn.type = "button";
      jumpBtn.dataset.filterCategory = selectedCategory;
      head.append(jumpBtn);
      detailPanel.append(head);

      matches.forEach((item) => detailPanel.append(createActivityRow(item)));
    }
  }

  const payersList = $("#statsTopPayersList");
  if (payersList) {
    payersList.replaceChildren();
    const payers = computeTopPayers(scopedEvents, 5);
    if (payers.length === 0) {
      payersList.append(createEmptyState("Aún no hay pagos registrados en esta selección."));
    } else {
      payers.forEach((payer) => payersList.append(createTopPayerRow(payer)));
    }
  }

  document.querySelectorAll("#statsVacasSort .sort-pill[data-sort]").forEach((btn) => {
    const active = btn.dataset.sort === vacasSort;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });

  const vacasList = $("#statsVacasList");
  if (vacasList) {
    vacasList.replaceChildren();
    const cards = events.map((eventData) => computeVacaCardData(eventData));
    if (vacasSort === "amount") {
      cards.sort((a, b) => b.total - a.total);
    } else if (vacasSort === "people") {
      cards.sort((a, b) => b.peopleCount - a.peopleCount);
    }
    cards.forEach((cardData) => {
      vacasList.append(createVacaCard(cardData, { isActive: cardData.id === activeEventId }));
    });
  }

  const nameInput = $("#inputUserName");
  if (nameInput && nameInput.value !== userName) {
    nameInput.value = userName;
  }
  updateProfilePreview({ $, name: userName });
}

export function renderVacaSwitcher({ $, events, activeEventId }) {
  const bar = $("#vacaSwitcherBar");
  if (!bar) return;

  bar.replaceChildren();
  events.forEach((eventData) => {
    const isActive = eventData.id === activeEventId;
    const total = eventData.expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
    const pill = createElement("button", `vaca-switch-pill${isActive ? " active" : ""}`);
    pill.type = "button";
    pill.dataset.eventId = eventData.id;
    pill.setAttribute("aria-pressed", String(isActive));
    pill.append(
      createElement("span", "vaca-switch-name", eventData.name),
      createElement("span", "vaca-switch-total", formatMoney(total)),
    );
    bar.append(pill);
  });

  const newBtn = createElement("button", "vaca-switch-pill is-new", "+ Nueva vaca");
  newBtn.type = "button";
  newBtn.dataset.action = "new-vaca";
  bar.append(newBtn);
}

export function renderQuickPayers({ $, expenses }) {
  const wrap = $("#quickPayerChips");
  const row = $("#quickPayerChipsRow");
  if (!wrap || !row) return;

  const names = uniquePeopleNames(expenses);
  row.replaceChildren();
  wrap.hidden = names.length === 0;

  names.slice(0, 12).forEach((name) => {
    const chip = createElement("button", "quick-chip", name);
    chip.type = "button";
    chip.dataset.payer = name;
    row.append(chip);
  });
}

export function renderCalcPreview({ $, expenses, hasPendingChanges }) {
  const textEl = $("#calcPreviewText");
  const staleBadge = $("#calcStaleBadge");
  const calcBtn = $("#btnCalcular");

  const people = getPeopleSummary(expenses);
  const subtotal = expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);

  if (textEl) {
    if (expenses.length === 0) {
      textEl.textContent = "Agrega al menos un gasto para calcular";
    } else {
      const approxShare = people.length > 0 ? subtotal / people.length : 0;
      textEl.textContent = `${people.length} ${
        people.length === 1 ? "persona" : "personas"
      } · Cuota aprox. ${formatMoney(approxShare)}`;
    }
  }

  if (staleBadge) {
    staleBadge.hidden = !hasPendingChanges || expenses.length === 0;
  }

  if (calcBtn) {
    calcBtn.disabled = expenses.length === 0;
  }
}

export function renderSummary({ $, eventData, expenses }) {
  const people = getPeopleSummary(expenses);
  const buyers = people.filter((person) => person.total > 0).length;
  const consumers = people.length - buyers;
  const subtotal = expenses.reduce((total, expense) => total + Number(expense.amount), 0);
  const estimatedPeople = Number(eventData.estimatedPeople) || people.length;

  $("#nombreEvento").textContent = eventData.name;
  $("#badgePersonas").textContent = `👥 ${people.length}/${estimatedPeople} personas`;
  $("#cantidadCompradores").textContent = String(buyers);
  $("#cantidadNoCompraron").textContent = String(consumers);
  $("#pozoActual").textContent = formatMoney(subtotal);
  $("#subtotalValue").textContent = formatMoney(subtotal);
  $("#countGastos").textContent = String(expenses.length);
  $("#resumenNoCompraron").textContent =
    consumers === 0
      ? "Ninguna persona agregada en $0."
      : `${consumers} ${consumers === 1 ? "persona agregada" : "personas agregadas"} en $0.`;
}

export function renderNameFilter({ $, expenses, nameFilter, filterPanelOpen }) {
  const filterButton = $("#btnFiltrarNombres");
  const panel = $("#filtroNombresPanel");
  const clearFilterButton = $("#btnQuitarFiltro");
  const chips = $("#nameFilterChips");
  const filtering = Boolean(canonicalName(nameFilter));
  const names = uniquePeopleNames(expenses);

  if (filterButton) {
    filterButton.hidden = expenses.length === 0;
    filterButton.classList.toggle("active", filterPanelOpen || filtering);
    filterButton.setAttribute("aria-expanded", String(filterPanelOpen || filtering));
  }

  if (panel) panel.hidden = expenses.length === 0 || (!filterPanelOpen && !filtering);
  if (clearFilterButton) clearFilterButton.hidden = !filtering;

  if (!chips) return;

  chips.replaceChildren();
  chips.hidden = names.length === 0 || panel?.hidden;

  names.forEach((name) => {
    const active = canonicalName(name) === canonicalName(nameFilter);
    const chip = createElement("button", "name-chip", name);
    chip.type = "button";
    chip.dataset.name = name;
    chip.classList.toggle("active", active);
    chip.setAttribute("aria-pressed", String(active));
    chips.append(chip);
  });
}

function createExpenseRow(expense, index, editingExpenseIndex = null) {
  const pendingGuest = isPendingAutoGuest(expense);
  const isEditing = editingExpenseIndex === index;
  const autoGuest = pendingGuest ? expense.autoGuest : "";
  const row = createElement(
    "article",
    `expense-item${pendingGuest ? " auto-guest-expense" : ""}${isEditing ? " is-editing" : ""}`,
  );
  const info = createElement("div", "expense-info");
  const icon = createElement("div", "expense-icon", iconosCategoria[expense.category] ?? "📦");
  const details = createElement("div");
  const name = createElement("span", "expense-name", expense.paidBy);
  if (isEditing) {
    name.append(createElement("span", "editing-badge", "Editando"));
  } else if (pendingGuest) {
    name.append(createElement("span", "guest-badge", "Automático"));
  }
  const category = createElement("span", "expense-tag", expense.category);
  const description = createElement("div", "expense-desc", expense.description);
  const right = createElement("div", "expense-right");
  const amount = createElement("span", "expense-amount", formatMoney(expense.amount));
  const editButton = createElement("button", "delete-btn edit-expense-btn");
  const deleteButton = createElement("button", "delete-btn");

  editButton.type = "button";
  editButton.dataset.index = String(index);
  editButton.setAttribute("aria-label", `Editar gasto de ${expense.paidBy}`);
  editButton.append(createIcon("edit"));

  deleteButton.type = "button";
  deleteButton.dataset.index = String(index);
  deleteButton.setAttribute("aria-label", `Eliminar gasto de ${expense.paidBy}`);
  deleteButton.append(createIcon("delete"));

  name.append(category);
  details.append(name, description);

  if (pendingGuest) {
    const rename = createElement("div", "guest-rename");
    const input = createElement("input", "guest-name-input");
    const saveButton = createElement("button", "save-guest-name-btn", "Poner nombre");
    input.type = "text";
    input.value = "";
    input.placeholder = `Nombre de ${autoGuest}`;
    input.setAttribute("aria-label", `Nombre de ${autoGuest}`);
    input.dataset.person = expense.paidBy;
    saveButton.type = "button";
    saveButton.dataset.person = expense.paidBy;
    rename.append(input, saveButton);
    details.append(rename);
  }

  info.append(icon, details);
  right.append(amount, editButton, deleteButton);
  row.append(info, right);
  return row;
}

export function renderExpenses({
  $,
  eventData,
  expenses,
  nameFilter,
  filterPanelOpen,
  editingExpenseIndex = null,
}) {
  const container = $("#expensesList");
  const visibleExpenses = filterExpenses(expenses, nameFilter);
  const filtering = Boolean(canonicalName(nameFilter));

  container.replaceChildren();
  container.classList.toggle("empty-list", visibleExpenses.length === 0);

  const clearBtn = $("#btnLimpiarGastos");
  if (clearBtn) clearBtn.hidden = expenses.length === 0;

  renderNameFilter({ $, expenses, nameFilter, filterPanelOpen });
  renderQuickPayers({ $, expenses });

  if (expenses.length === 0) {
    container.append(createElement("p", "", "Todavía no has agregado gastos."));
    renderSummary({ $, eventData, expenses });
    return;
  }

  if (visibleExpenses.length === 0) {
    container.append(
      createElement(
        "p",
        "",
        `Ningún gasto coincide con “${nameFilter.trim()}”. Los datos siguen guardados.`,
      ),
    );
    renderSummary({ $, eventData, expenses });
    $("#countGastos").textContent = `0/${expenses.length}`;
    return;
  }

  const loadedExpenses = visibleExpenses.filter(({ expense }) => !isPendingAutoGuest(expense));
  const pendingGuestExpenses = visibleExpenses.filter(({ expense }) => isPendingAutoGuest(expense));
  const splitGroups = loadedExpenses.length > 0 && pendingGuestExpenses.length > 0;

  if (splitGroups) {
    appendGroupTitle(container, "Personas y gastos");
    loadedExpenses.forEach(({ expense, index }) =>
      container.append(createExpenseRow(expense, index, editingExpenseIndex)),
    );
    appendGroupTitle(container, "Invitados automáticos por nombrar");
    pendingGuestExpenses.forEach(({ expense, index }) =>
      container.append(createExpenseRow(expense, index, editingExpenseIndex)),
    );
  } else {
    visibleExpenses.forEach(({ expense, index }) =>
      container.append(createExpenseRow(expense, index, editingExpenseIndex)),
    );
  }

  renderSummary({ $, eventData, expenses });
  if (filtering) {
    $("#countGastos").textContent = `${visibleExpenses.length}/${expenses.length}`;
  }
}

function createBalanceRow(person, expenses) {
  const pendingLabel = getPendingAutoGuestLabel(expenses, person.name);
  const isPending = Boolean(pendingLabel);
  const row = createElement("article", `balance-item${isPending ? " auto-guest-row" : ""}`);
  const left = createElement("div", "balance-left");
  const avatar = createElement("div", `avatar${isPending ? " auto-guest" : ""}`, initials(person.name));
  const details = createElement("div");
  const name = createElement("div", "balance-name", person.name);

  if (isPending) {
    avatar.style.background = `hsl(${autoGuestHue(pendingLabel)} 52% 42%)`;
    name.append(createElement("span", "guest-badge", "Automático"));
  }

  const paid = createElement(
    "div",
    "balance-paid",
    `Pagó ${formatMoney(person.totalPaid)} · Cuota ${formatMoney(person.fairShare)}`,
  );
  const balance = Number(person.balance);
  const chipClass =
    balance > 0 ? "chip-positive" : balance < 0 ? "chip-negative" : "chip-neutral";
  const chipText =
    balance > 0
      ? `Le deben ${formatMoney(balance)}`
      : balance < 0
        ? `Debe ${formatMoney(Math.abs(balance))}`
        : "Está saldado";
  const chip = createElement("span", `balance-chip ${chipClass}`, chipText);

  details.append(name, paid);

  if (isPending) {
    const rename = createElement("div", "guest-rename");
    const input = createElement("input", "guest-name-input");
    const saveButton = createElement("button", "save-guest-name-btn", "Poner nombre");
    input.type = "text";
    input.value = "";
    input.placeholder = `Nombre de ${pendingLabel}`;
    input.setAttribute("aria-label", `Nombre de ${pendingLabel}`);
    input.dataset.person = person.name;
    saveButton.type = "button";
    saveButton.dataset.person = person.name;
    rename.append(input, saveButton);
    details.append(rename);
  }

  left.append(avatar, details);
  row.append(left, chip);
  return row;
}

export function renderResults({
  $,
  eventData,
  expenses,
  result,
  paidTransfers = new Set(),
  scroll = true,
}) {
  $("#resultados").hidden = false;
  $("#totalGastado").textContent = formatMoney(result.total);
  $("#cantidadPersonas").textContent = String(result.people.length);
  $("#cantidadPagos").textContent = `${result.transfers.length} ${result.transfers.length === 1 ? "pago" : "pagos"}`;

  const { min: minimumShare, max: maximumShare } = minMax(
    result.people.map((person) => person.fairShare),
  );
  $("#cuotaJusta").textContent =
    minimumShare === maximumShare
      ? formatMoney(minimumShare)
      : `${formatMoney(minimumShare)}–${formatMoney(maximumShare)}`;

  const unnamedGuests = result.people.filter((person) =>
    Boolean(getPendingAutoGuestLabel(expenses, person.name)),
  ).length;
  const hint = $("#balancesHint");
  if (hint) {
    hint.hidden = unnamedGuests === 0;
    hint.textContent =
      unnamedGuests === 1
        ? "Hay 1 invitado automático sin nombre. Ponle un nombre para reconocerlo en la cuota."
        : `Hay ${unnamedGuests} invitados automáticos sin nombre. Ponles un nombre para reconocerlos en la cuota.`;
  }

  const balancesList = $("#balancesList");
  balancesList.replaceChildren();

  const regularPeople = result.people.filter(
    (person) => !getPendingAutoGuestLabel(expenses, person.name),
  );
  const pendingPeople = result.people.filter((person) =>
    Boolean(getPendingAutoGuestLabel(expenses, person.name)),
  );
  const splitBalances = regularPeople.length > 0 && pendingPeople.length > 0;

  if (splitBalances) {
    appendGroupTitle(balancesList, "Personas");
    regularPeople.forEach((person) => balancesList.append(createBalanceRow(person, expenses)));
    appendGroupTitle(balancesList, "Invitados automáticos por nombrar");
    pendingPeople.forEach((person) => balancesList.append(createBalanceRow(person, expenses)));
  } else {
    result.people.forEach((person) => balancesList.append(createBalanceRow(person, expenses)));
  }

  const transfersList = $("#transfersList");
  transfersList.replaceChildren();

  const progressEl = $("#transfersProgress");
  if (progressEl) {
    if (result.transfers.length === 0) {
      progressEl.hidden = true;
      progressEl.textContent = "";
    } else {
      const doneCount = result.transfers.filter((transfer) =>
        paidTransfers.has(`${transfer.from}->${transfer.to}:${transfer.amount}`),
      ).length;
      progressEl.hidden = false;
      progressEl.textContent = `${doneCount} de ${result.transfers.length} pagos completados`;
      progressEl.classList.toggle("is-complete", doneCount === result.transfers.length);
    }
  }

  if (result.transfers.length === 0) {
    transfersList.append(createElement("p", "success-message", "No hacen falta transferencias."));
  }

  result.transfers.forEach((transfer) => {
    const transferKey = `${transfer.from}->${transfer.to}:${transfer.amount}`;
    const isPaid = paidTransfers.has(transferKey);
    const alias = getAlias(eventData, transfer.to);
    const row = createElement("article", `transfer-item${isPaid ? " is-paid" : ""}`);
    const top = createElement("div", "transfer-top");
    const route = createElement("span", "", `${transfer.from} → ${transfer.to}`);
    const topRight = createElement("div", "transfer-top-right");
    const amount = createElement("span", "transfer-amount", formatMoney(transfer.amount));
    const paidButton = createElement(
      "button",
      `transfer-paid-btn${isPaid ? " active" : ""}`,
      isPaid ? "✓ Pagado" : "Pendiente",
    );
    const bottom = createElement("div", "transfer-bottom");
    const aliasEditor = createElement("div", "alias-editor");
    const aliasInput = createElement("input", "alias-input");
    const saveAliasButton = createElement("button", "save-alias-btn", "Guardar llave");
    const copyButton = createElement("button", "copy-btn", "Copiar detalle");

    paidButton.type = "button";
    paidButton.dataset.transferKey = transferKey;
    paidButton.setAttribute("aria-pressed", String(isPaid));
    aliasInput.type = "text";
    aliasInput.value = alias;
    aliasInput.placeholder = `Llave o cuenta de ${transfer.to}`;
    aliasInput.setAttribute("aria-label", `Llave o cuenta de ${transfer.to}`);
    saveAliasButton.type = "button";
    saveAliasButton.dataset.person = transfer.to;
    copyButton.type = "button";
    copyButton.dataset.from = transfer.from;
    copyButton.dataset.recipient = transfer.to;
    copyButton.dataset.amount = formatMoney(transfer.amount);

    topRight.append(amount, paidButton);
    aliasEditor.append(aliasInput, saveAliasButton);
    top.append(route, topRight);
    bottom.append(aliasEditor, copyButton);
    row.append(top, bottom);
    transfersList.append(row);
  });

  $("#checkFinal").textContent =
    minimumShare === maximumShare
      ? `Después de estas transferencias, cada persona habrá aportado ${formatMoney(minimumShare)}.`
      : `Para cerrar los centavos, las cuotas quedan entre ${formatMoney(minimumShare)} y ${formatMoney(maximumShare)}.`;

  if (scroll) {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    $("#resultados").scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "start",
    });
  }
}

export function renderEvents({ $, events, activeEventId }) {
  const container = $("#eventosList");
  container.replaceChildren();
  $("#cantidadEventos").textContent = `${events.length} ${events.length === 1 ? "evento" : "eventos"}`;

  events.forEach((eventData) => {
    const isSelected = eventData.id === activeEventId;
    const card = createElement("article", `event-option${isSelected ? " selected" : ""}`);
    const selectButton = createElement("button", "event-select");
    const details = createElement("div");
    const name = createElement("strong", "", `${eventData.type}: ${eventData.name}`);
    const people = new Set(eventData.expenses.map((expense) => canonicalName(expense.paidBy))).size;
    const total = eventData.expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
    const summary = createElement("span", "", `${people} personas · ${formatMoney(total)}`);
    const actions = createElement("div", "event-actions");
    const renameButton = createElement("button", "event-action rename-event");
    const deleteButton = createElement("button", "event-action delete-event");

    selectButton.type = "button";
    selectButton.dataset.eventId = eventData.id;
    selectButton.setAttribute("aria-pressed", String(isSelected));
    renameButton.type = "button";
    renameButton.dataset.eventId = eventData.id;
    renameButton.setAttribute("aria-label", `Renombrar ${eventData.name}`);
    renameButton.append(createIcon("edit"));
    deleteButton.type = "button";
    deleteButton.dataset.eventId = eventData.id;
    deleteButton.setAttribute("aria-label", `Eliminar ${eventData.name}`);
    deleteButton.append(createIcon("delete"));

    details.append(name, summary);
    selectButton.append(details, createIcon("check_circle"));
    actions.append(renameButton, deleteButton);
    card.append(selectButton, actions);
    container.append(card);
  });
}
