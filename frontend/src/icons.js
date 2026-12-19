const SVG_NS = "http://www.w3.org/2000/svg";

const ICON_PATHS = {
  home: [
    "M3 10.5 12 3l9 7.5",
    "M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5",
    "M9.5 21v-6h5v6",
  ],
  grid: [
    "M4 4h16v16H4z",
    "M9.5 9.5h5v5h-5z",
  ],
  clock: [
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z",
    "M12 6v6l4 2",
  ],
  chart: [
    "M4 5h16M4 10h16M4 15h16M4 20h16",
    "M8 5v15",
  ],
  smile: [
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z",
    "M8 14s1.5 2 4 2 4-2 4-2",
    "M9 9h.01M15 9h.01",
  ],
  dollar: [
    "M12 2v20",
    "M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6",
  ],
  user: [
    "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2",
    "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  ],
  users: [
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
    "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
    "M22 21v-2a4 4 0 0 0-3-3.87",
    "M16 3.13a4 4 0 0 1 0 7.75",
  ],
  arrow_up_right: [
    "M7 17 17 7",
    "M8 7h9v9",
  ],
  arrow_right: [
    "M5 12h14",
    "m13 6 6 6-6 6",
  ],
  plus: [
    "M12 5v14",
    "M5 12h14",
  ],
  more_horizontal: [
    "M5 12h.01",
    "M12 12h.01",
    "M19 12h.01",
  ],
  edit: [
    "M12 20h9",
    "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
  ],
  delete: [
    "M3 6h18",
    "M8 6V4h8v2",
    "M6 6l1 14h10l1-14",
    "M10 11v6",
    "M14 11v6",
  ],
  check_circle: [
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z",
    "m8.5 12.5 2.5 2.5 4.5-5",
  ],
  download: [
    "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
    "m7 10 5 5 5-5",
    "M12 15V3",
  ],
  upload: [
    "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
    "m17 8-5-5-5 5",
    "M12 3v12",
  ],
  close: [
    "M18 6 6 18",
    "M6 6l12 12",
  ],
  calculator: [
    "M4 2h16v20H4z",
    "M8 6h8M8 10h2M14 10h2M8 14h2M14 14h2M8 18h8",
  ],
  share: [
    "M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
    "M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
    "M18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
    "m8.6 13.5 6.8 4",
    "m15.4 6.5-6.8 4",
  ],
  rotate_ccw: [
    "M3 12a9 9 0 1 0 3-6.7L3 8",
    "M3 3v5h5",
  ],
  filter: [
    "M3 6h18",
    "M7 12h10",
    "M10 18h4",
  ],
  paste: [
    "M8 2h8v4H8z",
    "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2",
  ],
  check_double: [
    "m18 6-9.5 9.5L4 11",
    "m22 10-9.5 9.5",
  ],
  chevrons_up_down: [
    "m7 15 5 5 5-5",
    "m7 9 5-5 5 5",
  ],
  help: [
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z",
    "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3",
    "M12 17h.01",
  ],
};

export function createIcon(name, className = "icon") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");

  const paths = ICON_PATHS[name] ?? [];
  paths.forEach((d) => {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  });

  return svg;
}
