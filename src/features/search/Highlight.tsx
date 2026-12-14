import "./search.css";
import { highlightParts } from "@/core/collection";

/**
 * Text with the words a search found marked (SRCH-1, UI-18). `terms` are the search's words;
 * with none, the text is shown as it is.
 */
export function Highlight({
  text,
  terms,
}: {
  readonly text: string;
  readonly terms: readonly string[];
}) {
  if (terms.length === 0) return <>{text}</>;
  return (
    <>
      {highlightParts(text, terms).map((part, index) =>
        part.match ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text, in order.
          <mark key={index} className="tb-mark" data-testid="search-mark">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
