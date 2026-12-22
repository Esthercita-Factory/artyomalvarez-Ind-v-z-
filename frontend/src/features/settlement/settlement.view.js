import { formatMoney, minMax, transferKey } from "../../core/format.js";
import { autoGuestHue, initials } from "../../core/names.js";
import { getAlias } from "../../domain/aliases.js";
import { getPendingAutoGuestLabel } from "../../domain/guests.js";
import { getPeopleSummary } from "../../domain/selectors.js";
import { createElement } from "../../ui/components.js";

function appendGroupTitle(container, title) {
  container.append(createElement("p", "expense-group-title", title));
}

function createBalanceRow(person, expenses) {
  const pendingLabel = getPendingAutoGuestLabel(expenses, person.name);
  const isPending = Boolean(pendingLabel);
  const row = createElement("article", `balance-item${isPending ? " auto-guest-row" : ""}`);
  const left = createElement("div", "balance-left");
  const avatar = createElement(
    "div",
    `avatar${isPending ? " auto-guest" : ""}`,
    initials(person.name),
  );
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
  $("#cantidadPagos").textContent = `${result.transfers.length} ${
    result.transfers.length === 1 ? "pago" : "pagos"
  }`;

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
        paidTransfers.has(transferKey(transfer)),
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
    const key = transferKey(transfer);
    const isPaid = paidTransfers.has(key);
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
    paidButton.dataset.transferKey = key;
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

export function resetResultsDom($) {
  const resultsEl = $("#resultados");
  if (resultsEl) resultsEl.hidden = true;
  $("#balancesList")?.replaceChildren();
  $("#transfersList")?.replaceChildren();
  const progressEl = $("#transfersProgress");
  if (progressEl) {
    progressEl.hidden = true;
    progressEl.textContent = "";
  }
  const totalEl = $("#totalGastado");
  if (totalEl) totalEl.textContent = "$ 0,00";
  const peopleEl = $("#cantidadPersonas");
  if (peopleEl) peopleEl.textContent = "0";
  const fairShareEl = $("#cuotaJusta");
  if (fairShareEl) fairShareEl.textContent = "$ 0,00";
  const paymentsEl = $("#cantidadPagos");
  if (paymentsEl) paymentsEl.textContent = "0 pagos";
  const checkEl = $("#checkFinal");
  if (checkEl) checkEl.textContent = "";
  const hint = $("#balancesHint");
  if (hint) {
    hint.hidden = true;
    hint.textContent = "";
  }
}
