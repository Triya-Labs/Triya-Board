import "./kit.css";
import type { ReactNode } from "react";
import type { IconName } from "@/ui/icons";
import { Icon } from "@/ui/icons";

/**
 * What a list or a panel shows when it has nothing in it: what it is for and the next step,
 * with that step as a button (REDESIGN.md §1.3).
 */
export function EmptyState({
  icon,
  title,
  children,
  actions,
  testId,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
  readonly testId?: string;
}) {
  return (
    <div className="tb-empty" data-testid={testId}>
      <span className="tb-empty__icon">
        <Icon name={icon} size={32} />
      </span>
      <p className="tb-empty__title">{title}</p>
      {children ? <p className="tb-empty__text">{children}</p> : null}
      {actions ? <div className="tb-empty__actions">{actions}</div> : null}
    </div>
  );
}
