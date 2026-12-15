import "./kit.css";
import type { KeyboardEvent, ReactNode } from "react";
import { useId, useRef } from "react";
import type { IconName } from "@/ui/icons";
import { Icon } from "@/ui/icons";
import { moveIndex, rovingKey } from "./roving";
import { Tooltip } from "./Tooltip";

export interface RadioOption<Value extends string> {
  readonly value: Value;
  readonly label: string;
  readonly icon?: IconName;
  /** A second line under the label, in the list look. */
  readonly detail?: ReactNode;
  readonly disabled?: boolean;
  /** The option's own test id, for the end-to-end tests. */
  readonly testId?: string;
  /** What choosing it does, shown as the option's tooltip (UI-2). */
  readonly hint?: string;
}

export interface RadioGroupProps<Value extends string> {
  /** The question, shown above the options (or only to screen readers with `hideLabel`). */
  readonly label: string;
  readonly hideLabel?: boolean;
  readonly options: readonly RadioOption<Value>[];
  readonly value: Value | null;
  readonly onChange: (value: Value) => void;
  /** segmented: a row of joined buttons (Clean | Hand-drawn). list: one option per row. */
  readonly look?: "segmented" | "list";
  readonly testId?: string;
}

/**
 * One choice out of a few (UI-14): paper, orientation, strip, style. A real radio group: arrow
 * keys move and choose, Tab enters at the chosen option, and screen readers say which is
 * chosen. Every option is a full-size target.
 */
export function RadioGroup<Value extends string>({
  label,
  hideLabel,
  options,
  value,
  onChange,
  look = "segmented",
  testId,
}: RadioGroupProps<Value>) {
  const labelId = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = options.findIndex((option) => option.value === value);
  // Tab lands on the chosen option, or on the first that can be chosen.
  const tabStop =
    chosen !== -1 ? chosen : moveIndex(-1, options.length, "first", (i) => !!options[i]?.disabled);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const move = rovingKey(event.key, "both");
    if (!move) return;
    event.preventDefault();
    const next = moveIndex(index, options.length, move, (i) => !!options[i]?.disabled);
    const option = options[next];
    if (!option) return;
    onChange(option.value);
    buttons.current[next]?.focus();
  };

  return (
    <div className="tb-radio-group" data-look={look} data-testid={testId}>
      <span id={labelId} className={hideLabel ? "tb-visually-hidden" : "tb-radio-group__label"}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="tb-radio-group__options">
        {options.map((option, index) => {
          const button = (
            // biome-ignore lint/a11y/useSemanticElements: a button with role="radio" (WAI-ARIA radio group) gives a full-size target and the segmented look.
            <button
              key={option.value}
              ref={(element) => {
                buttons.current[index] = element;
              }}
              type="button"
              role="radio"
              aria-checked={option.value === value}
              tabIndex={index === tabStop ? 0 : -1}
              disabled={option.disabled}
              className="tb-radio"
              data-value={option.value}
              data-testid={option.testId}
              onClick={() => onChange(option.value)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              {option.icon ? <Icon name={option.icon} /> : null}
              <span className="tb-radio__text">
                <span>{option.label}</span>
                {option.detail && look === "list" ? (
                  <span className="tb-radio__detail">{option.detail}</span>
                ) : null}
              </span>
            </button>
          );
          return option.hint ? (
            <Tooltip key={option.value} text={option.hint}>
              {button}
            </Tooltip>
          ) : (
            button
          );
        })}
      </div>
    </div>
  );
}

/** A row of joined buttons, one of which is chosen: a radio group with the segmented look. */
export function Segmented<Value extends string>(props: Omit<RadioGroupProps<Value>, "look">) {
  return <RadioGroup {...props} look="segmented" />;
}
