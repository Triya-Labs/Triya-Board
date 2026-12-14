/**
 * Shapes in the theme's colours where content is about to appear (UI-20), so no screen is ever
 * a blank page while its code or data is on the way.
 *
 * `screen` is the start-up one: where the canvas's menu, toolbar, zoom and help will be. Its
 * styles are in tokens.css, part of the app shell, and index.html carries a static copy that
 * shows before any script has run. `lines` stands in for a list or a paragraph.
 */
export function Skeleton({
  variant = "screen",
  lines = 3,
}: {
  readonly variant?: "screen" | "lines";
  readonly lines?: number;
}) {
  if (variant === "lines") {
    return (
      <div className="tb-skeleton-lines" aria-busy="true" data-testid="skeleton">
        {Array.from({ length: lines }, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders, never reordered.
          <i key={index} />
        ))}
      </div>
    );
  }
  return (
    <div className="tb-skeleton" aria-busy="true" data-testid="skeleton">
      <i className="tb-skeleton__menu" />
      <i className="tb-skeleton__tools" />
      <i className="tb-skeleton__zoom" />
      <i className="tb-skeleton__help" />
    </div>
  );
}
