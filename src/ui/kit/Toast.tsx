/**
 * The toast is part of the app shell: it is drawn by src/ui/Notices.tsx from the notice store,
 * and raised anywhere with `showNotice(kind, text, { action })` (UI-9). This module is the kit's
 * entry for it.
 */
export type { Notice, NoticeAction } from "@/ui/noticeStore";
export { showNotice } from "@/ui/noticeStore";
