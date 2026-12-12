// A handful of 20px line icons, drawn on a 20 grid with 1.5px strokes in currentColor.
// Icons never carry meaning alone: each sits beside words, so they are hidden from screen readers.
// Every icon's class includes "icon", which draws the strokes (components.css).

const PATHS = {
  source:
    '<path d="M6 2.75h5.5L15.25 6.5v10a.75.75 0 0 1-.75.75h-8.5a.75.75 0 0 1-.75-.75V3.5A.75.75 0 0 1 6 2.75Z"/><path d="M11.25 2.75V6.75h4"/><path d="M8 10h5M8 13h5"/>',
  close: '<path d="M5 5l10 10M15 5 5 15"/>',
  search: '<circle cx="9" cy="9" r="5.25"/><path d="m13 13 4 4"/>',
  chevron: '<path d="m8 5 5 5-5 5"/>',
  external:
    '<path d="M11 4.75h4.25V9"/><path d="M15 5l-6.5 6.5"/><path d="M13 11.5V15a.75.75 0 0 1-.75.75H5a.75.75 0 0 1-.75-.75V7.75A.75.75 0 0 1 5 7h3.5"/>',
  info: '<circle cx="10" cy="10" r="7.25"/><path d="M10 9v4.5"/><path d="M10 6.5v.01"/>',
  gap: '<circle cx="10" cy="10" r="7.25"/><path d="M6.75 10h6.5"/>',
  // A dashed boundary: the thing exists, but sits outside what this measure counts.
  outside:
    '<rect x="3.75" y="3.75" width="12.5" height="12.5" rx="3" stroke-dasharray="2.5 2.25"/>',
  notApplicable: '<circle cx="10" cy="10" r="7.25"/><path d="m5 15 10-10"/>',
  alert:
    '<path d="M10 3.25 17.25 16H2.75L10 3.25Z"/><path d="M10 8.25v3.5"/><path d="M10 13.75v.01"/>',
  up: '<path d="M10 15.5v-11M5.5 9 10 4.5 14.5 9"/>',
  down: '<path d="M10 4.5v11M5.5 11 10 15.5l4.5-4.5"/>',
  same: '<path d="M4.5 10h11"/>',
  check: '<path d="m4.75 10.5 3.25 3.25 7.25-7.5"/>',
  theme:
    '<circle cx="10" cy="10" r="7.25"/><path d="M10 2.75v14.5A7.25 7.25 0 0 0 10 2.75Z" fill="currentColor" stroke="none"/>',
  share:
    '<path d="M10 12.5V3.25M6.75 6.25 10 3l3.25 3.25"/><path d="M6.5 9H5.25a.75.75 0 0 0-.75.75v6.5c0 .41.34.75.75.75h9.5c.41 0 .75-.34.75-.75v-6.5a.75.75 0 0 0-.75-.75H13.5"/>',
  sun: '<circle cx="10" cy="10" r="3.25"/><path d="M10 2.5v1.75M10 15.75v1.75M2.5 10h1.75M15.75 10h1.75M4.7 4.7l1.24 1.24M14.06 14.06l1.24 1.24M4.7 15.3l1.24-1.24M14.06 5.94l1.24-1.24"/>',
  moon: '<path d="M15.75 12.4A6.5 6.5 0 0 1 7.6 4.25a6.5 6.5 0 1 0 8.15 8.15Z"/>',
  device:
    '<rect x="2.75" y="4" width="14.5" height="9.5" rx="1.5"/><path d="M7.5 16.5h5M10 13.5v3"/>',
  menu: '<path d="M3.75 6h12.5M3.75 10h12.5M3.75 14h12.5"/>',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName, className = "icon"): string {
  // The stroke (none fill, currentColor, 1.5px, round ends) is set once in the stylesheet's .icon
  // rule rather than on each of the hundred thousand icons the site prints.
  return `<svg class="${className}" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">${PATHS[name]}</svg>`;
}
