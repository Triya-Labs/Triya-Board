import "./ProjectTree.css";
import { Link } from "wouter";
import { TREE_MAX_INDENT_LEVELS } from "@/core/limits";
import { UNFILED_PROJECT_ID } from "@/core/model";
import type { TreeRow } from "@/core/tree";
import { BoardIcon, ChevronIcon, FolderIcon, MoreIcon, ProjectIcon } from "@/ui/icons";

export interface ProjectTreeProps {
  /** The rows to show, top to bottom, from `buildTreeRows`. */
  readonly rows: readonly TreeRow[];
  /** Folds a project or folder shut, or opens it again. */
  readonly onToggle: (id: string) => void;
  /** Opens the actions for a row: new board, rename, move, delete, … */
  readonly onActions: (row: TreeRow) => void;
}

const INDENT_PX = 22;

function rowName(row: TreeRow): string {
  if (row.kind === "project") return row.project.name;
  if (row.kind === "folder") return row.folder.name;
  return row.board.number ? `${row.board.number} ${row.board.title}` : row.board.title;
}

/**
 * The project tree (HOME-1, ORG-1): projects, their folders to any depth, and the boards in
 * them. A flat list of rows, so depth costs nothing; every control is a full-size target and
 * nothing needs hover or a keyboard.
 */
export function ProjectTree({ rows, onToggle, onActions }: ProjectTreeProps) {
  return (
    <ul className="tb-tree" data-testid="project-tree">
      {rows.map((row) => {
        const name = rowName(row);
        const indent = Math.min(row.depth, TREE_MAX_INDENT_LEVELS) * INDENT_PX;
        const toggle =
          row.kind === "board" ? null : (
            <button
              type="button"
              className="tb-tree__main"
              data-testid="tree-toggle"
              aria-expanded={row.expanded}
              aria-label={`${name}, ${row.boardCount} ${row.boardCount === 1 ? "board" : "boards"}`}
              onClick={() => onToggle(row.id)}
            >
              <span className="tb-tree__chevron" data-open={row.expanded}>
                <ChevronIcon size={16} />
              </span>
              {row.kind === "project" ? <ProjectIcon /> : <FolderIcon />}
              <span className="tb-tree__name">{name}</span>
              {row.kind === "project" && row.project.numberPrefix !== "" ? (
                <span className="tb-tree__badge">{row.project.numberPrefix}</span>
              ) : null}
              {row.kind === "project" && row.id === UNFILED_PROJECT_ID ? (
                <span className="tb-tree__badge">Built in</span>
              ) : null}
              <span className="tb-tree__count">{row.boardCount}</span>
            </button>
          );
        return (
          <li
            key={`${row.kind}:${row.id}`}
            className={`tb-tree__row tb-tree__row--${row.kind}`}
            style={{ paddingLeft: indent }}
            data-testid={`tree-${row.kind}`}
            data-id={row.id}
            data-depth={row.depth}
            data-name={name}
          >
            {row.kind === "board" ? (
              <Link href={`/b/${row.board.id}`} className="tb-tree__main" data-testid="tree-link">
                <BoardIcon />
                <span className="tb-tree__name">
                  {row.board.number ? (
                    <span className="tb-tree__number">{row.board.number}</span>
                  ) : null}
                  {row.board.title}
                </span>
              </Link>
            ) : row.kind === "project" ? (
              // A heading that holds its own fold button, as in an accordion.
              <h3 className="tb-tree__heading">{toggle}</h3>
            ) : (
              toggle
            )}
            <button
              type="button"
              className="tb-tree__actions"
              data-testid="tree-actions"
              aria-label={`Actions for ${name}`}
              onClick={() => onActions(row)}
            >
              <MoreIcon />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
