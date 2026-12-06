import "./paperFields.css";
import type { SheetChoice } from "@/core/sheets";
import { paperDimensions } from "@/core/sheets";
import { SHEET_ORIENTATIONS, SHEET_SIZES } from "@/core/triyaMeta";

export interface PaperFieldsProps {
  readonly choice: SheetChoice;
  readonly onChange: (choice: SheetChoice) => void;
}

const ORIENTATION_LABEL = { portrait: "Portrait", landscape: "Landscape" } as const;

/** A little page, upright or on its side. Decoration next to the word. */
function PageIcon({ landscape }: { readonly landscape: boolean }) {
  const [width, height] = landscape ? [18, 13] : [13, 18];
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <rect
        x={(24 - width) / 2}
        y={(24 - height) / 2}
        width={width}
        height={height}
        rx="1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
    </svg>
  );
}

/**
 * The choice of a paper size and an orientation, for a sheet (SHT-1) or for a PDF of a board
 * without sheets (OUT-4). Every choice is a full-size button, so it works with a finger or a
 * pencil.
 */
export function PaperFields({ choice, onChange }: PaperFieldsProps) {
  return (
    <>
      <fieldset className="tb-paper__group">
        <legend>Paper size</legend>
        <div className="tb-paper__sizes">
          {SHEET_SIZES.map((option) => (
            <button
              key={option}
              type="button"
              className="tb-button tb-paper__option"
              aria-pressed={option === choice.size}
              data-testid={`paper-size-${option}`}
              onClick={() => onChange({ ...choice, size: option })}
            >
              <strong>{option}</strong>
              <span>{paperDimensions(option, choice.orientation)}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="tb-paper__group">
        <legend>Orientation</legend>
        <div className="tb-paper__orientations">
          {SHEET_ORIENTATIONS.map((option) => (
            <button
              key={option}
              type="button"
              className="tb-button tb-paper__option tb-paper__option--row"
              aria-pressed={option === choice.orientation}
              data-testid={`paper-orientation-${option}`}
              onClick={() => onChange({ ...choice, orientation: option })}
            >
              <PageIcon landscape={option === "landscape"} />
              {ORIENTATION_LABEL[option]}
            </button>
          ))}
        </div>
      </fieldset>
    </>
  );
}
