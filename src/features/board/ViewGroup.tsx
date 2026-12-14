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

const STYLE_OPTIONS = [
  { value: "clean", label: STYLE_NAMES.clean, icon: "style-clean" },
  { value: "hand-drawn", label: STYLE_NAMES["hand-drawn"], icon: "style-hand-drawn" },
] as const;

const NO_ANNOTATIONS = (): (() => void) => () => undefined;
const noState = (): AnnotationsState | undefined => undefined;

/**
 * The view group (UI-6), at the right end of Excalidraw's bottom row before its help: the
 * drawing style (CAN-2) as Clean | Hand-drawn, then the grid and snap switches (ANN-2). They
 * change how the board is drawn and how the pointer lands, not what is on it.
 */
export function ViewGroup({ styleMode, onStyle, readOnly, annotations }: ViewGroupProps) {
  const state = useSyncExternalStore(
    annotations?.subscribe ?? NO_ANNOTATIONS,
    annotations ? annotations.getState : noState,
  );
  const aids = state?.aids;
  return (
    <div className="tb-view-group" data-testid="view-group" data-style={styleMode}>
      <Tooltip text={`Style · ${STYLE_NAMES[styleMode]}`}>
        <Segmented
          label="Style"
          hideLabel
          testId="style-toggle"
          options={STYLE_OPTIONS.map((option) => ({ ...option, disabled: readOnly }))}
          value={styleMode}
          onChange={onStyle}
        />
      </Tooltip>
      <Switch
        label="Grid"
        testId="toggle-grid"
        checked={aids?.grid ?? false}
        disabled={!annotations}
        onChange={(grid) => annotations?.setAids({ grid })}
      />
      <Switch
        label="Snap"
        testId="toggle-snap"
        checked={aids?.snap ?? false}
        disabled={!annotations}
        onChange={(snap) => annotations?.setAids({ snap })}
      />
    </div>
  );
}
