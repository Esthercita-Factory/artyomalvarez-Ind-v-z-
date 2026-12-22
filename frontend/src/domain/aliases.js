import { canonicalName } from "../core/names.js";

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
