import "./thumbnails.css";
import { useEffect, useState } from "react";
import type { BoardRecord } from "@/core/model";
import type { ThumbnailState } from "@/core/thumbnails";
import { emptyDraftHash, thumbnailState } from "@/core/thumbnails";
import type { Storage } from "@/storage";
import { Icon } from "@/ui/icons";
import { onThumbnailChange } from "./signal";

interface Shown {
  readonly state: ThumbnailState;
  /** A `blob:` address of the picture, when there is one to show. */
  readonly url?: string;
}

/**
 * A board's picture (UI-19), for Home's cards and the Explorer's preview. It is shown from a
 * `blob:` address in an `<img>`, never as markup in the page, and in dark mode through
 * Excalidraw's own filter, so one light picture serves both themes. A board that has no picture
 * yet shows its icon; one with nothing drawn shows a paper outline and "No drawing yet". A new
 * picture replaces the old one as soon as it is made, in this window or another.
 */
export function BoardThumbnail({
  storage,
  board,
  testId,
}: {
  readonly storage: Pick<Storage, "thumbnails">;
  readonly board: Pick<BoardRecord, "id" | "draftHash">;
  readonly testId?: string;
}) {
  const [shown, setShown] = useState<Shown>();
  const [version, setVersion] = useState(0);

  useEffect(
    () =>
      onThumbnailChange((boardId) => {
        if (boardId === board.id) setVersion((count) => count + 1);
      }),
    [board.id],
  );

  const { id, draftHash } = board;
  useEffect(() => {
    // `version` counts new pictures: each one is read afresh.
    if (version < 0) return;
    let cancelled = false;
    let url: string | undefined;
    Promise.all([storage.thumbnails.get(id), emptyDraftHash()]).then(
      ([picture, blank]) => {
        if (cancelled) return;
        const state = thumbnailState({ draftHash }, picture?.draftHash, blank);
        if (state !== "blank" && picture && picture.bytes.byteLength > 0) {
          url = URL.createObjectURL(new Blob([picture.bytes], { type: picture.mimeType }));
        }
        // A board too large for a picture has an empty one: it shows its icon.
        setShown({ state: state === "blank" || url ? state : "missing", url });
      },
      (error: unknown) => console.error("A board's picture could not be read", error),
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [storage, id, draftHash, version]);

  if (shown?.url) {
    return (
      <div className="tb-thumb" data-testid={testId} data-state={shown.state}>
        <img className="tb-thumb__picture" src={shown.url} alt="" draggable={false} />
      </div>
    );
  }
  if (shown?.state === "blank") {
    return (
      <div className="tb-thumb tb-thumb--blank" data-testid={testId} data-state="blank">
        <span className="tb-thumb__paper" aria-hidden="true" />
        <span className="tb-thumb__note">No drawing yet</span>
      </div>
    );
  }
  return (
    <div
      className="tb-thumb tb-thumb--missing"
      data-testid={testId}
      data-state={shown?.state ?? "loading"}
    >
      {shown ? <Icon name="board" size={32} /> : null}
    </div>
  );
}
