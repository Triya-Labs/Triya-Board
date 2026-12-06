/**
 * The folder mirror (STO-2, ARCHITECTURE §10.3): an automatic, one-way copy of everything in a
 * folder the user linked, in the open format. Chrome and Edge only (`showDirectoryPicker`).
 *
 * Loaded on demand, once a folder is linked: never with the app shell or the editor's start.
 */
export type { MirrorJobOptions, MirrorJobOutcome, MirrorSource } from "./job";
export { runMirrorJob } from "./job";
export type { FolderHandle, MirrorRunnerOptions, MirrorRuntimeState } from "./runner";
export { folderPermission, kickMirror, mirrorSource, startMirrorRunner } from "./runner";
