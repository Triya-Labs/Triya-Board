import { useEffect, useState } from "react";
import type { BoardRecord } from "@/core/model";
import type { UsedNumber } from "@/core/numbering";
import { suggestNextNumber } from "@/core/numbering";
import type { Storage } from "@/storage";
import type { BoardDetails } from "@/ui/BoardDetailsDialog";
import { BoardDetailsDialog } from "@/ui/BoardDetailsDialog";

/** What the title dialog knows about the numbers of the board's project. */
interface Numbering {
  readonly used: readonly UsedNumber[];
  readonly suggestion: string | null;
}

/**
 * "Title and number…" for the open board (DOC-1, DOC-2, UI-5). The dialog is up at once; what
 * it needs to suggest a number and to warn about a duplicate arrives a moment later.
 */
export function TitleDialog({
  storage,
  board,
  onSave,
  onCancel,
}: {
  readonly storage: Storage;
  readonly board: BoardRecord;
  readonly onSave: (details: BoardDetails) => void;
  readonly onCancel: () => void;
}) {
  const [numbering, setNumbering] = useState<Numbering>({ used: [], suggestion: null });
  const { projectId } = board;

  useEffect(() => {
    let cancelled = false;
    Promise.all([storage.projects.get(projectId), storage.boards.numbersInProject(projectId)]).then(
      ([project, used]) => {
        if (cancelled) return;
        setNumbering({
          used,
          suggestion: suggestNextNumber(
            project?.numberPrefix ?? "",
            used.map((entry) => entry.number),
          ),
        });
      },
      (error: unknown) => console.error("The project's numbers could not be read", error),
    );
    return () => {
      cancelled = true;
    };
  }, [storage, projectId]);

  return (
    <BoardDetailsDialog
      heading="Title and number"
      saveLabel="Save"
      title={board.title}
      number={board.number}
      boardId={board.id}
      suggestedNumber={numbering.suggestion}
      usedNumbers={numbering.used}
      onSave={onSave}
      onCancel={onCancel}
    />
  );
}
