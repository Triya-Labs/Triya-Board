/**
 * The screens that are downloaded on demand: everything except the editor. The editor's start
 * is the app shell and the canvas and nothing else (PERF-1); the home screen, the Trash and
 * their dialogs arrive when they are asked for.
 *
 * This module is free of React, so the app's tiny entry script can use it to start a download
 * early.
 */
export const loadHome = () => import("@/features/home");
export const loadTrash = () => import("@/features/trash");
export const loadRevisions = () => import("@/features/revisions");
