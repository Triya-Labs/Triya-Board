import "./kit.css";
import type { KeyboardEvent } from "react";
import { useRef } from "react";
import type { IconName } from "@/ui/icons";
import { Icon } from "@/ui/icons";
import { moveIndex, rovingKey } from "./roving";

export interface TabItem<Id extends string> {
  readonly id: Id;
  readonly label: string;
  readonly icon?: IconName;
  /** A count after the label: "Sheets (2)". */
  readonly count?: number;
}

/**
 * Tabs over one panel (the dock's Library, Sheets, Revisions): a real tab list, arrow keys
 * move between tabs, Tab goes into the panel. The panel is rendered by the caller with
 * `tabPanelProps(id)`.
 */
export function Tabs<Id extends string>({
  label,
  tabs,
  value,
  onChange,
  idPrefix,
}: {
  readonly label: string;
  readonly tabs: readonly TabItem<Id>[];
  readonly value: Id;
  readonly onChange: (id: Id) => void;
  /** Ties the tabs to their panels: `${idPrefix}-tab-${id}` and `${idPrefix}-panel-${id}`. */
  readonly idPrefix: string;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const move = rovingKey(event.key, "horizontal");
    if (!move) return;
    event.preventDefault();
    const next = moveIndex(index, tabs.length, move);
    const tab = tabs[next];
    if (!tab) return;
    onChange(tab.id);
    buttons.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="tb-tabs">
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          ref={(element) => {
            buttons.current[index] = element;
          }}
          type="button"
          role="tab"
          id={`${idPrefix}-tab-${tab.id}`}
          aria-controls={`${idPrefix}-panel-${tab.id}`}
          aria-selected={tab.id === value}
          tabIndex={tab.id === value ? 0 : -1}
          className="tb-tab"
          onClick={() => onChange(tab.id)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          {tab.icon ? <Icon name={tab.icon} /> : null}
          <span>{tab.label}</span>
          {tab.count !== undefined ? <span className="tb-tab__count">{tab.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** The attributes of the panel that belongs to tab `id`. */
export function tabPanelProps(idPrefix: string, id: string) {
  return {
    role: "tabpanel",
    id: `${idPrefix}-panel-${id}`,
    "aria-labelledby": `${idPrefix}-tab-${id}`,
    tabIndex: 0,
  } as const;
}
