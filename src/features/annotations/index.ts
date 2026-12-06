/**
 * The annotation tools (ANN-1, ANN-2): dimension line, leader, revision cloud and numbered
 * balloon, the grid and snap toggles, and "Renumber balloons". The editor loads this once the
 * canvas is up; it is not part of the app's start (PERF-1).
 */
export type { AnnotationSettings, AnnotationsUiProps } from "./AnnotationsUi";
export { AnnotationsUi } from "./AnnotationsUi";
export type {
  AnnotationsController,
  AnnotationsControllerOptions,
  AnnotationsState,
} from "./controller";
export { ANNOTATION_SHORTCUTS, createAnnotationsController } from "./controller";
