/**
 * Feedback through the user's own email program (PRV-3). The app never sends anything itself:
 * it builds a `mailto:` address and the browser hands it to the email program. There is no form
 * and no request.
 */

/** What a feedback email starts with: the app's menus call it "Report bugs" (HELP-2). */
export const FEEDBACK_SUBJECT = "Triya Board bug report";

/**
 * The address feedback goes to, from the build-time constant `VITE_FEEDBACK_EMAIL`, or `null`
 * when the build has none, in which case nothing offers to send feedback. Only something that
 * looks like one address is taken: a stray value must not end up as a list of recipients or
 * as extra `mailto:` fields.
 */
export function feedbackAddress(configured: string | undefined): string | null {
  const address = configured?.trim() ?? "";
  return /^[^\s@,;?&<>"]+@[^\s@,;?&<>"]+\.[^\s@,;?&<>"]+$/.test(address) ? address : null;
}

/** The `mailto:` link for feedback: the address, and a subject line with the app's version. */
export function feedbackLink(address: string, appVersion: string): string {
  const subject = `${FEEDBACK_SUBJECT} (version ${appVersion})`;
  return `mailto:${address}?subject=${encodeURIComponent(subject)}`;
}
