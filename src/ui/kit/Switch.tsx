import "./kit.css";

/**
 * An on/off setting that takes effect at once (REDESIGN.md §5.4: independent settings are
 * switches, exclusive choices are radio groups). The whole row is the target.
 */
export function Switch({
  label,
  checked,
  onChange,
  disabled,
  testId,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly testId?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="tb-switch"
      disabled={disabled}
      data-testid={testId}
      onClick={() => onChange(!checked)}
    >
      <span className="tb-switch__label">{label}</span>
      <span className="tb-switch__track" aria-hidden="true">
        <span className="tb-switch__thumb" />
      </span>
    </button>
  );
}
