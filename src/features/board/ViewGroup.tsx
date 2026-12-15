import { useSyncExternalStore } from "react";
import type { StyleMode } from "@/core/style";
import type { AnnotationsController, AnnotationsState } from "@/features/annotations";
import { Segmented } from "@/ui/kit/RadioGroup";
import { Switch } from "@/ui/kit/Switch";
import { Tooltip } from "@/ui/kit/Tooltip";

export interface ViewGroupProps {
  readonly styleMode: StyleMode;
  readonly onStyle: (mode: StyleMode) => void;
  readonly readOnly: boolean;
  /** The annotation tools, which keep the grid and snap toggles. Undefined until loaded. */
  readonly annotations: AnnotationsController | undefined;
}

const STYLE_NAMES: Readonly<Record<StyleMode, string>> = {
  clean: "Clean",
  "hand-drawn": "Hand-drawn",
};

/**
 * What each control does, as its tooltip: shown on hover, on keyboard focus and on a long press
 * (UI-2). The help page says the same at more length.
 */
export const VIEW_HINTS = {
  clean:
    "Clean: crisp straight lines, sharp corners and a plain font for new shapes, and for any shapes selected now.",
  "hand-drawn":
    "Hand-drawn: sketchy lines, rounded corners and a handwritten font for new shapes, and for any shapes selected now.",
  grid: "Grid: shows a grid that new shapes, moves and annotation ends land on.",
  snap: "Snap: shapes line up with the shapes nearby as you draw and move them. Line, arrow and annotation ends catch on corners, middles and centres.",
} as const;

const STYLE_OPTIONS = [
  { value: "clean", label: STYLE_NAMES.clean, icon: "style-clean", hint: VIEW_HINTS.clean },
  {
    value: "hand-drawn",
    label: STYLE_NAMES["hand-drawn"],
    icon: "style-hand-drawn",
    hint: VIEW_HINTS["hand-drawn"],
  },
] as const;

const NO_ANNOTATIONS = (): (() => void) => () => undefined;
const noState = (): AnnotationsState | undefined => undefined;

/**
 * The view group (UI-6), at the right end of Excalidraw's bottom row before its help: the
 * drawing style (CAN-2) as Clean | Hand-drawn, then the grid and snap switches (ANN-2). The
 * style is for new shapes and the selection; grid and snap change how the pointer lands. Each
 * control says what it does in its tooltip (D-113).
 */
export function ViewGroup({ styleMode, onStyle, readOnly, annotations }: ViewGroupProps) {
  const state = useSyncExternalStore(
    annotations?.subscribe ?? NO_ANNOTATIONS,
    annotations ? annotations.getState : noState,
  );
  const aids = state?.aids;
  return (
    <div className="tb-view-group" data-testid="view-group" data-style={styleMode}>
      <Segmented
        label="Style"
        hideLabel
        testId="style-toggle"
        options={STYLE_OPTIONS.map((option) => ({ ...option, disabled: readOnly }))}
        value={styleMode}
        onChange={onStyle}
      />
      <Tooltip text={VIEW_HINTS.grid}>
        <Switch
          label="Grid"
          testId="toggle-grid"
          checked={aids?.grid ?? false}
          disabled={!annotations}
          onChange={(grid) => annotations?.setAids({ grid })}
        />
      </Tooltip>
      <Tooltip text={VIEW_HINTS.snap}>
        <Switch
          label="Snap"
          testId="toggle-snap"
          checked={aids?.snap ?? false}
          disabled={!annotations}
          onChange={(snap) => annotations?.setAids({ snap })}
        />
      </Tooltip>
    </div>
  );
}
