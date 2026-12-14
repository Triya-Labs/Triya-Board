import type { Page } from "@playwright/test";
import { andWaitForSave, drawShape, typeText } from "./canvas.ts";
import { createBoard, createFolder, createProject, leaveBoard, startAtHome } from "./home.ts";
import { boardWithSheet, changeDrawing, issueRevision } from "./revisions.ts";

/**
 * A small engineering library for Home's specs (UI-18): two projects, a folder, boards that are
 * issued, changed since issue, never issued and blank.
 *
 * - Unfiled: "Untitled sketch" (blank, the first launch's board)
 * - Pump Station (PS-): "PS-001 General arrangement" (issued Rev A, then changed),
 *   Piping/"PS-002 Suction header" (issued Rev A, "flange" in its drawing),
 *   Piping/"PS-003 Valve schedule" (never issued)
 * - Bridge (BR-): "BR-001 Pier 3 detail" (never issued)
 */
export async function homeScene(page: Page, { issue = true } = {}): Promise<void> {
  await startAtHome(page);
  await createProject(page, { name: "Pump Station", prefix: "PS-" });
  await createFolder(page, "project", "Pump Station", "Piping");

  await createBoard(page, "project", "Pump Station", { title: "General arrangement" });
  if (issue) {
    await boardWithSheet(page);
    await issueRevision(page, { date: "2026-11-20" });
    await changeDrawing(page);
  } else {
    await andWaitForSave(page, () => drawShape(page, "rectangle"));
  }
  await leaveBoard(page);

  await createBoard(page, "folder", "Piping", { title: "Suction header" });
  await andWaitForSave(page, () => typeText(page, "Weld neck flange DN200"));
  if (issue) {
    await boardWithSheet(page);
    await issueRevision(page, { date: "2026-12-02" });
  }
  await leaveBoard(page);

  await createBoard(page, "folder", "Piping", { title: "Valve schedule" });
  await andWaitForSave(page, () =>
    drawShape(page, "ellipse", { x: 0.4, y: 0.4 }, { x: 0.55, y: 0.6 }),
  );
  await leaveBoard(page);

  await createProject(page, { name: "Bridge", prefix: "BR-" });
  await createBoard(page, "project", "Bridge", { title: "Pier 3 detail" });
  await andWaitForSave(page, () =>
    drawShape(page, "diamond", { x: 0.35, y: 0.35 }, { x: 0.6, y: 0.65 }),
  );
  await leaveBoard(page);
}
