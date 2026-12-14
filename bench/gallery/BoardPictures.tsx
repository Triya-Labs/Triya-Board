import { Suspense, useEffect, useState } from "react";
import type { ThumbnailRecord } from "@/core/model";
import { emptyDraftHash } from "@/core/thumbnails";
import { BoardThumbnail } from "@/features/thumbnails";
import type { Storage } from "@/storage";
import pumpRoom from "./board-pump-room.webp";
import sheets from "./board-sheets.webp";

/**
 * Board pictures (UI-19, Phase 18) in each state Home will show them in (Phase 19): a picture, a
 * board that has none yet, and a board with nothing drawn. The pictures were made by the app
 * itself from this repository's own drawings (tests/fixtures/pump-room.excalidraw and the
 * three-sheet board of tests/e2e/sheetBoard.ts).
 */
const SAMPLES = [
  { id: "sheets", url: sheets, caption: "SK-014 · Pump house, three sheets" },
  { id: "pump-room", url: pumpRoom, caption: "SK-015 · Pump room" },
] as const;

type Thumbnails = Storage["thumbnails"];

function useSamplePictures(): { thumbnails: Thumbnails; blank: string } | undefined {
  const [ready, setReady] = useState<{ thumbnails: Thumbnails; blank: string }>();
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      emptyDraftHash(),
      ...SAMPLES.map(async (sample): Promise<ThumbnailRecord> => {
        const bytes = await (await fetch(sample.url)).arrayBuffer();
        return {
          boardId: sample.id,
          bytes,
          mimeType: "image/webp",
          draftHash: `hash-${sample.id}`,
          width: 480,
          height: 270,
          madeAt: 0,
        };
      }),
    ]).then(([blank, ...records]) => {
      if (cancelled) return;
      const rows = new Map(records.map((record) => [record.boardId, record]));
      setReady({
        blank,
        thumbnails: {
          get: async (boardId) => rows.get(boardId),
          versions: async () => new Map([...rows].map(([id, row]) => [id, row.draftHash])),
          put: async () => false,
          forget: async () => undefined,
        },
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return ready;
}

export function BoardPictures() {
  const samples = useSamplePictures();
  if (!samples) return null;
  const storage = { thumbnails: samples.thumbnails };
  const cards = [
    ...SAMPLES.map((sample) => ({
      id: sample.id,
      draftHash: `hash-${sample.id}`,
      caption: sample.caption,
      testId: `gallery-picture-${sample.id}`,
    })),
    {
      id: "not-yet",
      draftHash: "hash-not-yet",
      caption: "SK-016 · Opened on another device",
      testId: "gallery-picture-missing",
    },
    {
      id: "blank",
      draftHash: samples.blank,
      caption: "Untitled sketch",
      testId: "gallery-picture-blank",
    },
  ];
  return (
    <Suspense fallback={null}>
      {cards.map((card) => (
        <figure key={card.id} className="gallery__card">
          <BoardThumbnail storage={storage} board={card} testId={card.testId} />
          <figcaption>{card.caption}</figcaption>
        </figure>
      ))}
    </Suspense>
  );
}
