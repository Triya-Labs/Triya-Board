import { NAME_MAX_LENGTH } from "./limits";

/**
 * File names for what the app hands out (OUT-3, DATA-FORMAT "Naming rules"): built from the
 * document's number, revision and title, and safe on every desktop system.
 */

/** What identifies a document on paper: its number, revision and title (DOC-1). */
export interface DocumentIdentity {
  readonly title: string;
  /** The document number, or null when the board has none: it is then simply left out. */
  readonly number: string | null;
  /** The revision label, or null for a board that was never issued. */
  readonly revision: string | null;
}

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * A name that every desktop system accepts as a file name: characters Windows does not allow
 * become `-`, leading and trailing dots and spaces go, a reserved device name gets a trailing
 * `_`, and the name is cut to `maxLength` characters. Never empty.
 */
export function safeFileName(name: string, maxLength = NAME_MAX_LENGTH): string {
  const clean = name
    // Control characters included: they cannot be part of a file name anywhere.
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are the point
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, "-")
    .replace(/\s+/g, " ");
  const trim = (text: string) => text.replace(/^[. ]+|[. ]+$/g, "");
  const cut = trim(cutToLength(trim(clean), maxLength));
  if (cut === "") return "Untitled";
  // Windows reserves these names whatever follows the first dot: "CON.pdf" is still the console.
  return RESERVED.test(cut.split(".")[0] ?? "") ? `${cut}_` : cut;
}

/**
 * The first `maxLength` UTF-16 units of a name, never ending in half of a character: an emoji
 * cut in two would leave a name no file system takes.
 */
export function cutToLength(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  let cut = "";
  for (const character of text) {
    if (cut.length + character.length > maxLength) break;
    cut += character;
  }
  return cut;
}

/**
 * The document as it is referred to: "SK-001 Rev B Inlet manifold". A blank number is left out,
 * and so is the revision of a board that was never issued.
 */
export function documentName(identity: DocumentIdentity): string {
  const number = identity.number?.trim() ?? "";
  const revision = identity.revision?.trim() ?? "";
  return [number, revision === "" ? "" : `Rev ${revision}`, identity.title.trim()]
    .filter((part) => part !== "")
    .join(" ");
}

/** What is added to the name of a PDF of unissued changes (REV-9). */
export const DRAFT_SUFFIX = " DRAFT";
const PDF_EXTENSION = ".pdf";

/**
 * The file name of a document's PDF (OUT-3): "SK-001 Rev B Inlet manifold.pdf". A PDF of
 * unissued changes says so in its name too. A very long title is cut, never the number, the
 * revision or the extension.
 */
export function pdfFileName(identity: DocumentIdentity, options: { draft?: boolean } = {}): string {
  const suffix = options.draft === true ? DRAFT_SUFFIX : "";
  const room = NAME_MAX_LENGTH - suffix.length - PDF_EXTENSION.length;
  return `${safeFileName(documentName(identity), room)}${suffix}${PDF_EXTENSION}`;
}
