import "./kit.css";
import type { ReactNode } from "react";

export type ChipTone = "neutral" | "accent" | "ok" | "attention" | "danger";

/** A small label: "Rev A", "Draft", "A3 · L" (UI-2). It says something; it is not a button. */
export function Chip({
  tone = "neutral",
  children,
  testId,
}: {
  readonly tone?: ChipTone;
  readonly children: ReactNode;
  readonly testId?: string;
}) {
  return (
    <span className="tb-chip" data-tone={tone} data-testid={testId}>
      {children}
    </span>
  );
}
