import "./kit.css";
import type { HTMLAttributes, ReactNode } from "react";

/**
 * A floating group of controls with Excalidraw's island look: its background, shadow and
 * corners, so a Triya Board toolbar sits next to Excalidraw's as one of its own (UI-1).
 */
export function Island({
  children,
  orientation = "horizontal",
  ...rest
}: { readonly children: ReactNode; readonly orientation?: "horizontal" | "vertical" } & Omit<
  HTMLAttributes<HTMLDivElement>,
  "className"
>) {
  return (
    <div {...rest} className="tb-island" data-orientation={orientation}>
      {children}
    </div>
  );
}
