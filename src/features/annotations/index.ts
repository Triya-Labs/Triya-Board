/**
 * The annotation tools (ANN-1, ANN-2, UI-7): dimension line, leader, revision cloud and numbered
 * balloon, "Renumber balloons", and the grid and snap toggles the editor's view group shows. The
 * editor loads this once the canvas is up; it is not part of the app's start (PERF-1).
 */
export type { AnnotationSettings, AnnotationsUiProps } from "./AnnotationsUi";
export { AnnotationsUi, openAnnotations } from "./AnnotationsUi";
export type {
  AnnotationsController,
  AnnotationsControllerOptions,
  AnnotationsState,
} from "./controller";
export { ANNOTATION_SHORTCUTS, createAnnotationsController } from "./controller";
