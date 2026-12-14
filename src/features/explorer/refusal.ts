import {
  BoardNotFoundError,
  BuiltInProjectError,
  InvalidMoveError,
  ItemNotFoundError,
  NameTakenError,
} from "@/storage";

/**
 * Why a tree change was refused, in words (REDESIGN.md §6.3). Storage refuses with a typed error
 * and changes nothing; the tree is read again afterwards, so it shows the data as it is.
 */
export function refusal(error: unknown): string {
  if (error instanceof NameTakenError || error instanceof BuiltInProjectError) {
    return `${error.message} Nothing was changed.`;
  }
  if (error instanceof InvalidMoveError) {
    return `${error.message.replace(/\.$/, "")}. Nothing was changed.`;
  }
  if (error instanceof ItemNotFoundError || error instanceof BoardNotFoundError) {
    return "Something here was changed in another window, so nothing was changed. The list now shows it as it is.";
  }
  return "Nothing was changed.";
}
