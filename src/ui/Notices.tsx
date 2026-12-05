import "./notices.css";
import { useNoticeStore } from "./noticeStore";

/** The messages raised with `showNotice`, stacked at the top of the screen. */
export function Notices() {
  const notices = useNoticeStore((state) => state.notices);
  const dismiss = useNoticeStore((state) => state.dismiss);
  if (notices.length === 0) return null;
  return (
    <div className="tb-notices" data-testid="notices">
      {notices.map((notice) => (
        <div
          key={notice.id}
          className="tb-notice"
          role={notice.kind === "error" ? "alert" : "status"}
          data-testid="notice"
          data-kind={notice.kind}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            className="tb-button"
            data-testid="notice-dismiss"
            onClick={() => dismiss(notice.id)}
          >
            Dismiss
          </button>
        </div>
      ))}
    </div>
  );
}
