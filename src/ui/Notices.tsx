import "./notices.css";
import { useNoticeStore } from "./noticeStore";

/**
 * The messages raised with `showNotice`, as toasts stacked at the bottom centre of the screen,
 * above the bottom row of controls and never over the drawing toolbar (UI-9, REDESIGN.md §5.3).
 * The stack is a polite live region; an error is announced at once.
 */
export function Notices() {
  const notices = useNoticeStore((state) => state.notices);
  const dismiss = useNoticeStore((state) => state.dismiss);
  return (
    <section className="tb-toasts" data-testid="notices" aria-live="polite" aria-label="Messages">
      {notices.map((notice) => (
        <div
          key={notice.id}
          className="tb-toast"
          role={notice.kind === "error" ? "alert" : "status"}
          data-testid="notice"
          data-kind={notice.kind}
        >
          <span className="tb-toast__text">{notice.text}</span>
          {notice.action ? (
            <button
              type="button"
              className="tb-button tb-button--quiet tb-toast__action"
              data-testid="notice-action"
              onClick={() => {
                dismiss(notice.id);
                notice.action?.run();
              }}
            >
              {notice.action.label}
            </button>
          ) : null}
          <button
            type="button"
            className="tb-icon-button tb-toast__close"
            data-testid="notice-dismiss"
            aria-label="Dismiss"
            onClick={() => dismiss(notice.id)}
          >
            {/* Drawn here rather than taken from icons.tsx, which is too big for the app shell. */}
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
              <path
                d="M6.5 6.5l11 11M17.5 6.5l-11 11"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      ))}
    </section>
  );
}
