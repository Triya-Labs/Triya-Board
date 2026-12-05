/**
 * The few icons Triya Board's own screens use, drawn for this app. Each is decoration next to a
 * text label or inside a control that has an accessible name of its own.
 */

interface IconProps {
  readonly size?: number;
}

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function Icon({ size = 20, children }: IconProps & { readonly children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const ChevronIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="m9 6 6 6-6 6" {...stroke} />
  </Icon>
);

export const ProjectIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4 7h16v12H4zM9 7V5h6v2" {...stroke} />
  </Icon>
);

export const FolderIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3.5 6.5h6l2 2h9v10h-17z" {...stroke} />
  </Icon>
);

export const BoardIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M5 4h14v16H5zM8 9h8M8 13h5" {...stroke} />
  </Icon>
);

export const MoreIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="5" cy="12" r="1.6" fill="currentColor" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" />
    <circle cx="19" cy="12" r="1.6" fill="currentColor" />
  </Icon>
);

export const SearchIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="11" cy="11" r="6" {...stroke} />
    <path d="m16 16 4 4" {...stroke} />
  </Icon>
);

export const TrashIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" {...stroke} />
  </Icon>
);
