import "./dialogs.css";
import { useState } from "react";
import { NAME_MAX_LENGTH, NUMBER_MAX_LENGTH } from "@/core/limits";
import type { ProjectRecord, RevisionScheme, StripVariant } from "@/core/model";
import {
  DEFAULT_REVISION_SCHEME,
  labelAt,
  parseCustomLabels,
  REVISION_SCHEMES,
} from "@/core/revisions";
import { DEFAULT_STRIP_VARIANT, STRIP_VARIANTS } from "@/core/strip";
import { Dialog } from "@/ui/Dialog";

/** What the dialog collects. The same shape creates a project and changes one. */
export interface ProjectSettings {
  readonly name: string;
  readonly numberPrefix: string;
  readonly revisionScheme: RevisionScheme;
  readonly customRevisionLabels: readonly string[];
  readonly defaultStripVariant: StripVariant;
}

export interface ProjectDialogProps {
  /** The project whose settings are changed, or undefined to create one. */
  readonly project?: ProjectRecord;
  readonly onSave: (settings: ProjectSettings) => void;
  readonly onCancel: () => void;
}

/**
 * A project's settings (TREE-15): its name first, then its "Drawing defaults": the prefix of its
 * document numbers (DOC-2), how it labels revisions (REV-3) and the title strip its boards carry
 * unless they choose their own (TTL-1). A new project needs only a name; the defaults show a
 * one-line summary and a live sample of the first number, the first revision and the strip.
 */
export function ProjectDialog({ project, onSave, onCancel }: ProjectDialogProps) {
  const [name, setName] = useState(project?.name ?? "");
  const [prefix, setPrefix] = useState(project?.numberPrefix ?? "");
  const [scheme, setScheme] = useState(project?.revisionScheme ?? DEFAULT_REVISION_SCHEME);
  const [custom, setCustom] = useState((project?.customRevisionLabels ?? []).join(", "));
  const [strip, setStrip] = useState(project?.defaultStripVariant ?? DEFAULT_STRIP_VARIANT);
  const labels = parseCustomLabels(custom);

  const firstNumber = prefix.trim() === "" ? null : `${prefix.trim()}001`;
  const first = [0, 1, 2]
    .map((index) => labelAt({ scheme, customLabels: labels }, index))
    .filter((label) => label !== null);
  const typedLabels = custom.split(/[,\n]/).filter((part) => part.trim() !== "").length;
  const labelProblem =
    scheme !== "custom"
      ? null
      : labels.length === 0
        ? "Type at least one label."
        : typedLabels > labels.length
          ? "A label that is there twice is kept once."
          : null;
  const stripName = STRIP_VARIANTS.find((choice) => choice.variant === strip)?.name ?? "";
  const summary = [
    firstNumber ? `Numbers ${firstNumber}, …` : "No numbers",
    first.length > 0
      ? `revisions ${first.join(", ")}${scheme === "custom" ? "" : ", …"}`
      : "no revision labels yet",
    strip === "none" ? "no title strip" : `${stripName.toLowerCase()} title strip`,
  ].join(" · ");

  return (
    <Dialog
      heading={project ? "Project settings" : "New project"}
      testId="project-dialog"
      onSubmit={() => {
        if (labelProblem === "Type at least one label.") return;
        onSave({
          name,
          numberPrefix: prefix,
          revisionScheme: scheme,
          customRevisionLabels: labels,
          defaultStripVariant: strip,
        });
      }}
      onCancel={onCancel}
    >
      <label className="tb-field">
        Name
        <input
          className="tb-dialog__input"
          data-testid="project-name"
          data-autofocus
          value={name}
          maxLength={NAME_MAX_LENGTH}
          autoComplete="off"
          placeholder="Pump Station"
          onChange={(event) => setName(event.target.value)}
        />
      </label>

      <fieldset className="tb-defaults" data-testid="project-defaults">
        <legend className="tb-defaults__legend">Drawing defaults</legend>
        <p className="tb-dialog__hint" data-testid="project-defaults-summary">
          {summary}. {project ? "" : "Optional: these can be changed later."}
        </p>
        <div className="tb-defaults__sample" data-testid="project-sample">
          <span className="tb-defaults__sample-cell">
            <span className="tb-defaults__sample-label">First board</span>
            <span data-testid="sample-number">{firstNumber ?? "—"}</span>
          </span>
          <span className="tb-defaults__sample-cell">
            <span className="tb-defaults__sample-label">First revision</span>
            <span data-testid="sample-revision">{first[0] ? `Rev ${first[0]}` : "—"}</span>
          </span>
          <span className="tb-defaults__sample-cell">
            <span className="tb-defaults__sample-label">Title strip</span>
            <span data-testid="sample-strip">{stripName}</span>
          </span>
        </div>

        <label className="tb-field">
          Number prefix (optional)
          <input
            className="tb-dialog__input"
            data-testid="project-prefix"
            value={prefix}
            maxLength={NUMBER_MAX_LENGTH - 6}
            placeholder="SK-"
            autoComplete="off"
            autoCapitalize="characters"
            onChange={(event) => setPrefix(event.target.value)}
          />
          <span className="tb-dialog__hint">
            {firstNumber
              ? `New boards are offered the next free number, such as ${firstNumber}.`
              : "With a prefix, new boards are offered the next free number."}
          </span>
        </label>
        <fieldset className="tb-choice" data-testid="project-scheme">
          <legend>Revisions</legend>
          {REVISION_SCHEMES.map((choice) => (
            <label
              key={choice.scheme}
              className="tb-button tb-choice__option"
              data-testid={`scheme-${choice.scheme}`}
              data-checked={scheme === choice.scheme}
            >
              <input
                type="radio"
                name="revision-scheme"
                className="tb-visually-hidden"
                checked={scheme === choice.scheme}
                onChange={() => setScheme(choice.scheme)}
              />
              {choice.name}
            </label>
          ))}
        </fieldset>
        {scheme === "custom" ? (
          <label className="tb-field">
            Revision labels, in order, separated by commas
            <input
              className="tb-dialog__input"
              data-testid="project-custom-labels"
              value={custom}
              placeholder="Draft, IFR, IFC"
              autoComplete="off"
              aria-invalid={labelProblem === "Type at least one label."}
              onChange={(event) => setCustom(event.target.value)}
            />
            {labelProblem ? (
              <span
                className="tb-dialog__warning"
                role="status"
                data-testid="custom-labels-problem"
              >
                {labelProblem}
              </span>
            ) : null}
          </label>
        ) : null}
        <p className="tb-dialog__hint" data-testid="scheme-example">
          {first.length > 0
            ? `Revisions will be suggested as ${first.join(", ")}${scheme === "custom" ? "" : ", …"}`
            : "Type the labels to use, for example Draft, IFR, IFC."}
        </p>
        <fieldset className="tb-choice" data-testid="project-strip">
          <legend>Title strip on sheets</legend>
          {STRIP_VARIANTS.map((choice) => (
            <label
              key={choice.variant}
              className="tb-button tb-choice__option"
              data-testid={`project-strip-${choice.variant}`}
              data-checked={strip === choice.variant}
            >
              <input
                type="radio"
                name="strip-variant"
                className="tb-visually-hidden"
                checked={strip === choice.variant}
                onChange={() => setStrip(choice.variant)}
              />
              {choice.name}
            </label>
          ))}
        </fieldset>
        <p className="tb-dialog__hint">
          Used by every board of the project that has not chosen its own in its sheet list.
        </p>
      </fieldset>
      <div className="tb-dialog__actions">
        <button type="button" className="tb-button" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="tb-button tb-button--primary" data-testid="project-save">
          {project ? "Save" : "Create project"}
        </button>
      </div>
    </Dialog>
  );
}
