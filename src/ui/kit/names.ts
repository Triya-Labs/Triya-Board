import { NAME_MAX_LENGTH } from "@/core/limits";

/**
 * What an inline name field accepts (REDESIGN.md §6.3): trimmed, never empty, at most
 * NAME_MAX_LENGTH characters, no control characters. Returns the name to keep, or why not.
 */
export type NameCheck =
  | { readonly ok: true; readonly name: string }
  | { readonly ok: false; readonly reason: string };

// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it finds.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

export function checkName(raw: string, maxLength = NAME_MAX_LENGTH): NameCheck {
  const name = raw.trim();
  if (name === "") return { ok: false, reason: "Type a name." };
  if (CONTROL.test(name)) return { ok: false, reason: "A name cannot hold control characters." };
  if ([...name].length > maxLength) {
    return { ok: false, reason: `A name can be at most ${maxLength} characters long.` };
  }
  return { ok: true, name };
}
