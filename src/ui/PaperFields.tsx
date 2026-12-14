import "./paperFields.css";
import type { SheetChoice } from "@/core/sheets";
import { paperDimensions, paperSize } from "@/core/sheets";
import type { SheetOrientation, SheetSize } from "@/core/triyaMeta";
import { SHEET_ORIENTATIONS, SHEET_SIZES } from "@/core/triyaMeta";
import { RadioGroup } from "@/ui/kit/RadioGroup";

export interface PaperFieldsProps {
  readonly choice: SheetChoice;
  readonly onChange: (choice: SheetChoice) => void;
}

const ORIENTATION_LABEL = { portrait: "Portrait", landscape: "Landscape" } as const;

/** The largest paper, A2, fills the picture's box; the others are drawn to the same scale. */
const PICTURE_BOX = 88;
const LARGEST = Math.max(...SHEET_SIZES.map((size) => paperSize(size, "portrait").height));

/**
 * A small picture of the chosen paper, to scale with the others and turned as it will print,
 * with its size in millimetres or inches under it (UI-12).
 */
function PaperPicture({ choice }: { readonly choice: SheetChoice }) {
  const paper = paperSize(choice.size, choice.orientation);
  const scale = PICTURE_BOX / LARGEST;
  const width = Math.max(8, paper.width * scale);
  const height = Math.max(8, paper.height * scale);
  return (
    <figure className="tb-paper__picture" data-testid="paper-picture">
      <svg
        viewBox={`0 0 ${PICTURE_BOX} ${PICTURE_BOX}`}
        width={PICTURE_BOX}
        height={PICTURE_BOX}
        aria-hidden="true"
        focusable="false"
      >
        <rect
          className="tb-paper__sheet"
          x={(PICTURE_BOX - width) / 2}
          y={(PICTURE_BOX - height) / 2}
          width={width}
          height={height}
          rx="2"
        />
      </svg>
      <figcaption data-testid="paper-picture-size">
        {choice.size} {ORIENTATION_LABEL[choice.orientation].toLowerCase()},{" "}
        {paperDimensions(choice.size, choice.orientation)}
      </figcaption>
    </figure>
  );
}

/**
 * The choice of a paper size and an orientation, for a sheet (SHT-1) or for a PDF of a board
 * without sheets (OUT-4): two radio groups (UI-14), every option a full-size target, the sizes
 * shown live for the orientation chosen, and a picture of the paper.
 */
export function PaperFields({ choice, onChange }: PaperFieldsProps) {
  return (
    <div className="tb-paper">
      <div className="tb-paper__choices">
        <RadioGroup<SheetSize>
          label="Paper size"
          look="list"
          value={choice.size}
          options={SHEET_SIZES.map((size) => ({
            value: size,
            label: size,
            detail: paperDimensions(size, choice.orientation),
            testId: `paper-size-${size}`,
          }))}
          onChange={(size) => onChange({ ...choice, size })}
        />
        <RadioGroup<SheetOrientation>
          label="Orientation"
          value={choice.orientation}
          options={SHEET_ORIENTATIONS.map((orientation) => ({
            value: orientation,
            label: ORIENTATION_LABEL[orientation],
            testId: `paper-orientation-${orientation}`,
          }))}
          onChange={(orientation) => onChange({ ...choice, orientation })}
        />
      </div>
      <PaperPicture choice={choice} />
    </div>
  );
}
