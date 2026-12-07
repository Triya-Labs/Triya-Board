import { feedbackAddress, feedbackLink } from "@/core/feedback";

declare global {
  interface ImportMetaEnv {
    /** Where "Send feedback" writes to (PRV-3). Set at build time; without it there is no item. */
    readonly VITE_FEEDBACK_EMAIL?: string;
  }
  interface Window {
    /** The end-to-end tests' stand-in for the build-time address; read only under the tests. */
    __triyaFeedbackEmail?: string;
  }
}

/**
 * The `mailto:` link of "Send feedback" (PRV-3), or `null` when this build was made without a
 * feedback address, in which case the item is not shown.
 */
export function feedbackHref(): string | null {
  const configured =
    window.__TRIYA_E2E__ === true && window.__triyaFeedbackEmail !== undefined
      ? window.__triyaFeedbackEmail
      : import.meta.env.VITE_FEEDBACK_EMAIL;
  const address = feedbackAddress(configured);
  return address === null ? null : feedbackLink(address, __APP_VERSION__);
}

/** Hands the feedback link to the user's email program. Nothing is sent by the app. */
export function openFeedback(href: string): void {
  const link = document.createElement("a");
  link.href = href;
  link.click();
}
