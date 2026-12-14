/**
 * Triya Board's icons (REDESIGN.md §5.2), drawn for this app on the same grid as Excalidraw's
 * menu icons: a 24-unit box with 1.5-unit round strokes, shown at 20 px. Each icon is decoration
 * next to a text label, or inside a control that has an accessible name of its own.
 *
 * src/ui/icons.test.ts renders every icon and checks its box and stroke.
 */

/** Line work, and dots that would be too small as strokes, on the 24-unit grid. */
interface IconDrawing {
  readonly d: string;
  readonly dots?: ReadonlyArray<readonly [x: number, y: number]>;
}

const FOLDER =
  "M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2h8A1.5 1.5 0 0 1 20.5 9v8.5A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z";
const CIRCLE = "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z";
const PAGE = "M6 3.5h8l4.5 4.5v12.5H6zM14 3.5V8h4.5";

export const ICONS = {
  home: { d: "M4 11.5 12 5l8 6.5M6.5 9.5V19h11V9.5M10 19v-5h4v5" },
  folder: { d: FOLDER },
  "folder-open": {
    d: "M3.5 18V6.5a1 1 0 0 1 1-1H9l2 2h7a1 1 0 0 1 1 1V10M3.5 18l2.6-7.2a1 1 0 0 1 .94-.66h13.06a.6.6 0 0 1 .56.8l-2.46 6.56a.8.8 0 0 1-.75.5z",
  },
  project: {
    d: "M4.5 8h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3.5 13h17",
  },
  board: {
    d: "M6 4h12a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8.5 9h7M8.5 12.5h7M8.5 16h4",
  },
  sheet: { d: "M4 6h16v12H4zM13 14h7M13 14v4" },
  sheets: { d: "M7.5 8.5h13v10h-13zM3.5 15.5v-10h13M14 15h6.5M14 15v3.5" },
  revision: { d: "M4 4.5h7l8.5 8.5-6.5 6.5-8.5-8.5z", dots: [[8.5, 8.5]] },
  issue: { d: "M20 4 3.5 10.5l6.5 3 3 6.5zM20 4l-10 9.5" },
  draft: { d: "M11 20H5V4h9l4 4v3.5M14 4v4h4M13 20v-2.5l5.5-5.5 2.5 2.5-5.5 5.5z" },
  pdf: { d: `${PAGE}M8.5 12h7v4.5h-7z` },
  download: { d: "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" },
  export: { d: "M12 14.5V4M7.5 8.5 12 4l4.5 4.5M5 13.5v6h14v-6" },
  import: { d: "M12 4v10.5M7.5 10 12 14.5l4.5-4.5M5 13.5v6h14v-6" },
  "insert-pdf": { d: "M13 20.5H6v-17h8l4.5 4.5v5.5M14 3.5V8h4.5M18 15.5v6M15 18.5h6" },
  backup: { d: "M4 5h16v4H4zM5.5 9v10h13V9M10 12.5h4" },
  mirror: {
    d: "M4.5 12a7.5 7.5 0 0 1 12.8-5.3M19.5 12a7.5 7.5 0 0 1-12.8 5.3M17.5 3.5v3.2h-3.2M6.5 20.5v-3.2h3.2",
  },
  reconnect: {
    d: "M9.5 14.5l5-5M8 11l-2 2a3.5 3.5 0 0 0 5 5l2-2M16 13l2-2a3.5 3.5 0 0 0-5-5l-2 2",
  },
  storage: {
    d: "M5 6.5C5 5.1 8.1 4 12 4s7 1.1 7 2.5S15.9 9 12 9 5 7.9 5 6.5zM5 6.5v11C5 18.9 8.1 20 12 20s7-1.1 7-2.5v-11M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5",
  },
  trash: {
    d: "M4.5 7h15M10 4.5h4M6.5 7l.8 12a1 1 0 0 0 1 .9h7.4a1 1 0 0 0 1-.9l.8-12M10 11v5M14 11v5",
  },
  restore: { d: "M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5V8H8M12 8.5V12l2.5 1.5" },
  rename: { d: "M4.5 19.5h4l10-10a2.1 2.1 0 0 0-3-3l-10 10zM13.5 8.5l3 3M13 19.5h6.5" },
  move: { d: `${FOLDER}M9 13h6M12.5 10.5 15 13l-2.5 2.5` },
  duplicate: { d: "M9 9h10.5v10.5H9zM15 9V4.5H4.5V15H9" },
  "new-folder": { d: `${FOLDER}M12 10.5v5M9.5 13h5` },
  "new-board": {
    d: "M12.5 20H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v7.5M8.5 9h7M8.5 12.5h4M18 15.5v6M15 18.5h6",
  },
  "new-project": {
    d: "M12 19H4.5a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1h15a1 1 0 0 1 1 1v3.5M9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M18 15v6M15 18h6",
  },
  search: { d: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20" },
  filter: { d: "M4 5.5h16l-6 7v5.5l-4 1.5v-7z" },
  sort: { d: "M7 4.5v15M4 16.5l3 3 3-3M17 19.5v-15M14 7.5l3-3 3 3" },
  "grid-view": { d: "M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z" },
  "list-view": {
    d: "M9 6h11M9 12h11M9 18h11",
    dots: [
      [5, 6],
      [5, 12],
      [5, 18],
    ],
  },
  "collapse-all": { d: "M7 4.5l5 5 5-5M7 19.5l5-5 5 5" },
  reveal: {
    d: "M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  },
  "quick-open": {
    d: "M4 5.5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 8.5h16M11 11a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM13 15.5l2 2",
  },
  explorer: { d: "M4.5 4.5h5v4h-5zM14.5 10.5h5v4h-5zM14.5 16h5v4h-5zM7 8.5v9.5h7.5M7 12.5h7.5" },
  library: {
    d: "M4.5 19.5v-14a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v14m-4 0h4m0 0V8a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v11.5m-4 0h4m0 0 2.4-10.7a1 1 0 0 1 1.2-.75l1.5.35a1 1 0 0 1 .75 1.2L17.5 19.6",
  },
  "drag-handle": {
    d: "",
    dots: [
      [9, 6.5],
      [15, 6.5],
      [9, 12],
      [15, 12],
      [9, 17.5],
      [15, 17.5],
    ],
  },
  pin: { d: "M9 4.5h6M10 4.5v5l-3 3.5h10l-3-3.5v-5M12 13v6.5" },
  settings: { d: "M4.5 7h9M17.5 7h2M4.5 17h2M10.5 17h9M15.5 4.5v5M8.5 14.5v5" },
  "theme-light": {
    d: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 3.5V5M12 19v1.5M3.5 12H5M19 12h1.5M6 6l1 1M17 17l1 1M6 18l1-1M17 7l1-1",
  },
  "theme-dark": { d: "M19.5 14.5a7.5 7.5 0 0 1-10-10 7.5 7.5 0 1 0 10 10z" },
  "theme-system": { d: "M4 5h16v11H4zM9 20h6M12 16v4M12 5v11" },
  about: {
    d: "M5.5 4.5h13a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM12 11v5",
    dots: [[12, 8]],
  },
  feedback: {
    d: "M4.5 6A1.5 1.5 0 0 1 6 4.5h12A1.5 1.5 0 0 1 19.5 6v8a1.5 1.5 0 0 1-1.5 1.5h-8L6 19v-3.5a1.5 1.5 0 0 1-1.5-1.5z",
  },
  keyboard: {
    d: "M4.5 6.5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM8 14.5h8",
    dots: [
      [7, 10.5],
      [10.3, 10.5],
      [13.7, 10.5],
      [17, 10.5],
    ],
  },
  help: {
    d: `${CIRCLE}M9.75 9.5a2.25 2.25 0 1 1 3.2 2.04c-.58.27-.95.84-.95 1.48v.48`,
    dots: [[12, 16.5]],
  },
  close: { d: "M6.5 6.5l11 11M17.5 6.5l-11 11" },
  more: {
    d: "",
    dots: [
      [5.5, 12],
      [12, 12],
      [18.5, 12],
    ],
  },
  check: { d: "M5 12.5l4.5 4.5L19 7.5" },
  chevron: { d: "M9.5 6l6 6-6 6" },
  undo: { d: "M9 14 4.5 9.5 9 5M4.5 9.5h10a5 5 0 0 1 0 10H11" },
  warning: { d: "M12 4.5l8.5 15h-17zM12 10v4", dots: [[12, 16.8]] },
  info: { d: `${CIRCLE}M12 11v5`, dots: [[12, 8]] },
  lock: { d: "M6.5 11h11v8.5h-11zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" },
  grid: { d: "M4.5 4.5h15v15h-15zM4.5 9.5h15M4.5 14.5h15M9.5 4.5v15M14.5 4.5v15" },
  snap: { d: "M6 4.5v7a6 6 0 0 0 12 0v-7h-3.5v7a2.5 2.5 0 0 1-5 0v-7zM6 8.5h3.5M14.5 8.5H18" },
  renumber: { d: "M10.5 7H20M10.5 12H20M10.5 17H20M5 5.5v4M4 13.5a1.25 1.25 0 1 1 2 1L4 17h2.5" },
  "style-clean": { d: "M5 7h14v10H5z" },
  "style-hand-drawn": {
    d: "M5.2 7.3c4.5-.6 9.2-.4 13.6.1.4 3.1.3 6.3-.1 9.4-4.6.4-9.1.5-13.5-.1-.4-3.2-.3-6.3 0-9.4z",
  },
} satisfies Record<string, IconDrawing>;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

/** The grid every icon is drawn on, and its stroke, in grid units (checked by icons.test.ts). */
export const ICON_VIEW_BOX = "0 0 24 24";
export const ICON_STROKE = 1.5;

interface IconProps {
  /** Shown size in CSS pixels. Default 20, Excalidraw's own icon size. */
  readonly size?: number;
}

export function Icon({ name, size = 20 }: IconProps & { readonly name: IconName }) {
  const drawing: IconDrawing = ICONS[name];
  return (
    <svg
      className="tb-icon"
      viewBox={ICON_VIEW_BOX}
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-icon={name}
      fill="none"
      stroke="currentColor"
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {drawing.d ? <path d={drawing.d} /> : null}
      {drawing.dots?.map(([x, y]) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r={1.1} fill="currentColor" stroke="none" />
      ))}
    </svg>
  );
}

// The names the screens of the first cycle import.
export const ChevronIcon = (props: IconProps) => <Icon name="chevron" {...props} />;
export const ProjectIcon = (props: IconProps) => <Icon name="project" {...props} />;
export const FolderIcon = (props: IconProps) => <Icon name="folder" {...props} />;
export const BoardIcon = (props: IconProps) => <Icon name="board" {...props} />;
export const MoreIcon = (props: IconProps) => <Icon name="more" {...props} />;
export const SearchIcon = (props: IconProps) => <Icon name="search" {...props} />;
export const TrashIcon = (props: IconProps) => <Icon name="trash" {...props} />;
export const CloseIcon = (props: IconProps) => <Icon name="close" {...props} />;
