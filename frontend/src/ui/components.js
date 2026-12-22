import { formatMoney, formatRelativeDate, iconosCategoria } from "../core/format.js";
import { initials } from "../core/names.js";
import { createIcon } from "./icons.js";

export const CATEGORY_TONES = {
  Insumos: "brand",
  Pasajes: "mint",
  Herramientas: "amber",
  Otros: "indigo",
};

export function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function createBadge(text, tone = "neutral") {
  return createElement("span", `pill-badge tone-${tone}`, text);
}

export function createKpiCard({ iconName, tone = "brand", label, value, sublabel, sublabelIcon }) {
  const card = createElement("article", "kpi-card");
  const iconBox = createElement("span", `kpi-icon tone-${tone}`);
  iconBox.append(createIcon(iconName));
  const labelEl = createElement("span", "kpi-label", label);
  const valueEl = createElement("strong", "kpi-value", value);
  const subEl = createElement("span", `kpi-sub tone-${tone}`);
  if (sublabelIcon) {
    subEl.append(createIcon(sublabelIcon, "icon icon-xs"));
  }
  subEl.append(document.createTextNode(sublabel));
  card.append(iconBox, labelEl, valueEl, subEl);
  return card;
}

export function createVacaCard(vaca, { isActive = false } = {}) {
  const isMassive = vaca.mode === "massive";
  const tone = isMassive ? "mint" : "brand";
  const card = createElement("button", `vaca-card${isActive ? " is-active" : ""}`);
  card.type = "button";
  card.dataset.eventId = vaca.id;

  const topRow = createElement("div", "vaca-card-top");
  topRow.append(createBadge(isMassive ? "Vaca masiva" : "Modo simple", tone));
  if (isActive) {
    topRow.append(createBadge("Activa", "neutral"));
  }

  const title = createElement("strong", "vaca-card-title", vaca.name);
  const amount = createElement("span", "vaca-card-amount", formatMoney(vaca.total));
  const meta = createElement(
    "span",
    "vaca-card-meta",
    `${vaca.peopleCount} de ${vaca.estimatedPeople} personas`,
  );

  const progressWrap = createElement("div", "vaca-progress-wrap");
  const track = createElement("div", "vaca-progress-track");
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-label", `Avance de ${vaca.name}`);
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  track.setAttribute("aria-valuenow", String(vaca.progressPercent));
  const fill = createElement("div", `vaca-progress-fill tone-${tone}`);
  fill.style.width = `${vaca.progressPercent}%`;
  track.append(fill);

  const pct = createElement("span", `vaca-progress-pct tone-${tone}`, `${vaca.progressPercent}%`);
  progressWrap.append(track, pct);

  card.append(topRow, title, amount, meta, progressWrap);
  return card;
}

export function createActivityRow(item) {
  const row = createElement("button", "activity-row");
  row.type = "button";
  row.dataset.eventId = item.eventId;

  const iconBox = createElement(
    "span",
    "activity-icon",
    iconosCategoria[item.category] ?? "📦",
  );
  iconBox.setAttribute("aria-hidden", "true");

  const info = createElement("div", "activity-info");
  const title = createElement("strong", "activity-title", item.description || "Gasto");
  const subtitle = createElement(
    "span",
    "activity-subtitle",
    `${item.eventName} · ${item.paidBy}`,
  );
  info.append(title, subtitle);

  const right = createElement("div", "activity-right");
  const amountText = item.amount > 0 ? `+${formatMoney(item.amount)}` : formatMoney(0);
  const amount = createElement("span", "activity-amount", amountText);
  const date = createElement("span", "activity-date", formatRelativeDate(item.createdAt));
  right.append(amount, date);

  row.append(iconBox, info, right);
  return row;
}

export function createCategoryStatRow(stat, { isSelected = false } = {}) {
  const tone = CATEGORY_TONES[stat.category] ?? "brand";
  const row = createElement("button", `category-stat-row${isSelected ? " is-selected" : ""}`);
  row.type = "button";
  row.dataset.category = stat.category;
  row.setAttribute("aria-pressed", String(isSelected));

  const top = createElement("div", "category-stat-top");
  const label = createElement("span", "category-stat-label");
  label.append(
    createElement("span", "category-stat-emoji", iconosCategoria[stat.category] ?? "📦"),
    document.createTextNode(`${stat.category} (${stat.count})`),
  );
  const value = createElement("strong", "category-stat-value", formatMoney(stat.total));
  top.append(label, value);

  const track = createElement("div", "category-progress-track");
  const fill = createElement("div", `vaca-progress-fill tone-${tone}`);
  fill.style.width = `${stat.percent}%`;
  track.append(fill);

  const pct = createElement("span", `category-stat-pct text-${tone}`, `${stat.percent}%`);
  row.append(top, track, pct);
  return row;
}

export function createMiniKpiCard({ label, value, sublabel, tone = "brand" }) {
  const card = createElement("article", "mini-kpi-card");
  card.append(
    createElement("span", "mini-kpi-label", label),
    createElement("strong", "mini-kpi-value", value),
    createElement("span", `mini-kpi-sub text-${tone}`, sublabel),
  );
  return card;
}

export function createTopPayerRow(payer) {
  const row = createElement("button", "payer-stat-row");
  row.type = "button";
  row.dataset.payer = payer.name;

  const avatar = createElement("span", "avatar payer-avatar", initials(payer.name) || "?");
  const body = createElement("div", "payer-stat-body");
  const top = createElement("div", "category-stat-top");
  top.append(
    createElement(
      "span",
      "category-stat-label",
      `${payer.name} (${payer.count})`,
    ),
    createElement("strong", "category-stat-value", formatMoney(payer.total)),
  );
  const track = createElement("div", "category-progress-track");
  const fill = createElement("div", `vaca-progress-fill tone-mint`);
  fill.style.width = `${payer.percent}%`;
  track.append(fill);
  body.append(top, track);

  row.append(avatar, body);
  return row;
}

export function createEmptyState(text, className = "empty-state-box") {
  return createElement("p", className, text);
}
