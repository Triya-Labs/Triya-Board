import { useId } from "react";
import type { StripVariant } from "@/core/model";
import { STRIP_VARIANTS, stripVariantName } from "@/core/strip";
import { Button } from "@/ui/kit/Button";
import { RadioGroup } from "@/ui/kit/RadioGroup";
import type { SheetsController, StripState } from "./controller";
import { authorLine, stripSource } from "./labels";

export interface StripSectionProps {
  readonly controller: SheetsController;
  readonly strip: StripState;
}

/**
 * The board's title strip, in the Sheets tab (TTL-1, TTL-3, UI-12): which variant its sheets
 * carry and where that comes from, and the author line as it will print. A board follows its
 * project's default until another option is chosen here, which overrides it for this board;
 * "Reset to project default" makes it follow again.
 */
export function StripSection({ controller, strip }: StripSectionProps) {
  const headingId = useId();
  const own = strip.ownVariant !== null;
  const projectName = stripVariantName(strip.projectDefault);
  return (
    <section className="tb-strip" aria-labelledby={headingId} data-testid="strip-section">
      <h3 id={headingId} className="tb-strip__heading">
        Title strip
      </h3>
      <div className="tb-strip__source" data-testid="strip-source" data-own={own}>
        <span>{stripSource(own, projectName)}</span>
        {own ? (
          <Button
            variant="quiet"
            data-testid="strip-use-project"
            onClick={() => controller.setStripVariant(null)}
          >
            Reset to project default
          </Button>
        ) : null}
      </div>
      <div data-testid="strip-variant" data-variant={strip.variant}>
        <RadioGroup<StripVariant>
          label="Title strip on every sheet"
          hideLabel
          look="list"
          value={strip.variant}
          options={STRIP_VARIANTS.map((choice) => ({
            value: choice.variant,
            label: choice.name,
            testId: `strip-${choice.variant}`,
            detail: choice.variant === strip.projectDefault ? "Project default" : undefined,
          }))}
          onChange={(variant) => {
            // The option already in force changes nothing, so it does not override the project.
            if (variant !== strip.variant) controller.setStripVariant(variant);
          }}
        />
      </div>
      {own ? null : (
        <p className="tb-strip__note" data-testid="strip-follows-project">
          Choosing another strip overrides the project's default for this board only.
        </p>
      )}
      <div className="tb-strip__author" data-testid="strip-author-preview">
        <span className="tb-strip__author-line" data-testid="strip-author-line">
          {authorLine(strip.author)}
        </span>
        <Button variant="quiet" data-testid="strip-author" onClick={controller.editAuthor}>
          {strip.author ? "Change…" : "Add your name…"}
        </Button>
      </div>
      <p className="tb-strip__note">
        Your name is kept on this device and shown on every board you draw here.
      </p>
    </section>
  );
}
