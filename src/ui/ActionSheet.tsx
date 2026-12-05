import { Dialog } from "./Dialog";

export interface SheetAction {
  /** Stable id. The button gets the test id `action-<id>`. */
  readonly id: string;
  readonly label: string;
  readonly danger?: boolean;
  readonly onSelect: () => void;
}

export interface ActionSheetProps {
  /** What the actions apply to: the name of the project, folder or board. */
  readonly heading: string;
  readonly actions: readonly SheetAction[];
  readonly onClose: () => void;
}

/**
 * The actions for one item, as a list of full-size buttons. It takes the place of a context
 * menu, which a finger or a pencil cannot open (PRD §2).
 */
export function ActionSheet({ heading, actions, onClose }: ActionSheetProps) {
  return (
    <Dialog heading={heading} testId="action-sheet" onSubmit={onClose} onCancel={onClose}>
      <div className="tb-action-sheet">
        {actions.map((action, index) => (
          <button
            key={action.id}
            type="button"
            className={action.danger ? "tb-button tb-button--danger-quiet" : "tb-button"}
            data-testid={`action-${action.id}`}
            data-autofocus={index === 0 ? true : undefined}
            onClick={action.onSelect}
          >
            {action.label}
          </button>
        ))}
      </div>
      <div className="tb-dialog__actions">
        <button type="submit" className="tb-button tb-button--quiet" data-testid="action-close">
          Close
        </button>
      </div>
    </Dialog>
  );
}
