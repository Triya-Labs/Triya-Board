import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { IconName } from "@/ui/icons";
import { Icon } from "@/ui/icons";

export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: "tb-button tb-button--primary",
  secondary: "tb-button",
  quiet: "tb-button tb-button--quiet",
  danger: "tb-button tb-button--danger",
};

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  readonly variant?: ButtonVariant;
  readonly icon?: IconName;
  readonly children: ReactNode;
}

/**
 * A button with a text label (UI-2). Primary is the one filled button of a screen or dialog;
 * secondary is outlined; quiet is text only; danger is for "Move to Trash" and the like.
 * Its height follows the input: 36 px with a mouse, 44 px by touch (UI-3).
 */
export function Button({
  variant = "secondary",
  icon,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button {...rest} type={type} className={VARIANT_CLASS[variant]}>
      {icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  );
}

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children"> {
  readonly icon: IconName;
  /** The button's name, for screen readers and the tooltip. Required: there is no visible text. */
  readonly label: string;
  /** A toggle: shown as selected while true. */
  readonly pressed?: boolean;
}

/** A square button with an icon only. Its name is `label`; pair it with a <Tooltip>. */
export function IconButton({ icon, label, pressed, type = "button", ...rest }: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className="tb-icon-button"
      aria-label={label}
      aria-pressed={pressed}
    >
      <Icon name={icon} />
    </button>
  );
}
