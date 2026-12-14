/**
 * What the Explorer works on (REDESIGN.md §6): projects, folders and boards, named by kind and
 * id. Ids are unique within a kind; the key adds the kind, so a selection can hold any mix.
 */
export type ItemKind = "project" | "folder" | "board";

export interface ItemRef {
  readonly kind: ItemKind;
  readonly id: string;
}

/** A place something can be put: the root of a project, or a folder in it. */
export interface PlaceRef {
  readonly projectId: string;
  /** Null for the root of the project. */
  readonly folderId: string | null;
}

export function itemKey(item: ItemRef): string {
  return `${item.kind}:${item.id}`;
}

export function parseItemKey(key: string): ItemRef {
  const at = key.indexOf(":");
  const kind = key.slice(0, at);
  if (kind !== "project" && kind !== "folder" && kind !== "board") {
    throw new Error(`Not an item key: ${key}`);
  }
  return { kind, id: key.slice(at + 1) };
}

/** "3 items", "1 board", "2 folders": what a selection is, in words. */
export function describeItems(items: readonly ItemRef[]): string {
  const kinds = new Set(items.map((item) => item.kind));
  const one = kinds.size === 1 ? [...kinds][0] : undefined;
  const noun = one ?? "item";
  return `${items.length} ${noun}${items.length === 1 ? "" : "s"}`;
}
