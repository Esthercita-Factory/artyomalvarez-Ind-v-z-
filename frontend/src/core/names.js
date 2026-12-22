export const AUTO_GUEST_REGEX = /^invitado\s+(\d+)$/i;

export function normalizeDisplayName(name) {
  return String(name ?? "").trim().replace(/\s+/g, " ");
}

export function canonicalName(name) {
  return normalizeDisplayName(name)
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLocaleLowerCase("es");
}

export function normalizeAutoGuestLabel(name) {
  const match = normalizeDisplayName(name).match(AUTO_GUEST_REGEX);
  return match ? `Invitado ${Number(match[1])}` : "";
}

export function autoGuestNumber(label) {
  const match = normalizeDisplayName(label).match(AUTO_GUEST_REGEX);
  return match ? Number(match[1]) : 0;
}

export function autoGuestHue(label) {
  const number = autoGuestNumber(label);
  return (number * 47) % 360;
}

export function initials(name) {
  return normalizeDisplayName(name)
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}
