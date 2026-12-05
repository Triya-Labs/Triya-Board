import { STRIP_VARIANTS, stripVariantName } from "@/core/strip";
import type { SheetsController, StripState } from "./controller";

export interface StripSectionProps {
  readonly controller: SheetsController;
  readonly strip: StripState;
}

/**
 * The board's title strip, in the sheet list (TTL-1, TTL-3): which variant its sheets carry, and
 * the name shown as "Drawn by". A board follows its project's choice until it makes its own.
 */
export function StripSection({ controller, strip }: StripSectionProps) {
  return (
    <section className="tb-strip" aria-label="Title strip" data-testid="strip-section">
      <fieldset
        className="tb-strip__choice"
        data-testid="strip-variant"
        data-variant={strip.variant}
      >
        <legend>Title strip</legend>
        {STRIP_VARIANTS.map((choice) => (
          <button
            key={choice.variant}
            type="button"
            className="tb-button tb-strip__option"
            data-testid={`strip-${choice.variant}`}
            aria-pressed={strip.variant === choice.variant}
            onClick={() => controller.setStripVariant(choice.variant)}
          >
            {choice.name}
          </button>
        ))}
      </fieldset>
      {strip.ownVariant === null ? (
        <p className="tb-strip__note" data-testid="strip-follows-project">
          This board uses its project's choice.
        </p>
      ) : (
        <button
          type="button"
          className="tb-button tb-button--quiet tb-strip__row"
          data-testid="strip-use-project"
          onClick={() => controller.setStripVariant(null)}
        >
          Use the project's choice ({stripVariantName(strip.projectDefault)})
        </button>
      )}
      <button
        type="button"
        className="tb-button tb-button--quiet tb-strip__row"
        data-testid="strip-author"
        onClick={controller.editAuthor}
      >
        {strip.author ? `Drawn by ${strip.author}. Change…` : "Add your name as “Drawn by”…"}
      </button>
    </section>
  );
}
