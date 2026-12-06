import { describe, expect, it } from "vitest";
import { contents, MemoryFolder } from "@/mirror/testSupport";
import { createDirectoryWriter, OutsideMirrorError } from "./directoryWriter";

/** The directory back end of the export writer (ARCHITECTURE §10.2, STO-2). */
describe("the directory writer", () => {
  it("writes folders and files inside Triya Board, and reads them back", async () => {
    const root = new MemoryFolder("Documents");
    const writer = createDirectoryWriter(root);
    await writer.mkdir("Triya Board/Empty");
    await writer.writeFile("Triya Board/P/a.json", "{}\n");
    await writer.writeFile("Triya Board/P/b.pdf", new Uint8Array([1, 2]));
    const { files, dirs } = contents(root);
    expect(dirs).toEqual(["Triya Board", "Triya Board/Empty", "Triya Board/P"]);
    expect([...files.keys()].sort()).toEqual(["Triya Board/P/a.json", "Triya Board/P/b.pdf"]);
    expect(await writer.readFile("Triya Board/P/b.pdf")).toEqual(new Uint8Array([1, 2]));
    expect(await writer.readFile("Triya Board/P/none.pdf")).toBeNull();
  });

  it("never touches anything outside Triya Board", async () => {
    const writer = createDirectoryWriter(new MemoryFolder("Documents"));
    for (const path of [
      "notes.txt",
      "Other/notes.txt",
      "Triya Board/../notes.txt",
      "Triya Board//x",
    ]) {
      await expect(writer.writeFile(path, "x")).rejects.toBeInstanceOf(OutsideMirrorError);
      await expect(writer.removeFile(path)).rejects.toBeInstanceOf(OutsideMirrorError);
    }
    await expect(writer.removeFile("Triya Board")).rejects.toBeInstanceOf(OutsideMirrorError);
    expect(await writer.removeEmptyDir("Triya Board")).toBe(false);
  });

  it("removes a folder only when it is empty, and never a file of that name", async () => {
    const root = new MemoryFolder("Documents");
    const writer = createDirectoryWriter(root);
    await writer.writeFile("Triya Board/P/mine.txt", "kept");
    await writer.writeFile("Triya Board/file", "kept");
    await writer.mkdir("Triya Board/Q");
    expect(await writer.removeEmptyDir("Triya Board/P")).toBe(false);
    expect(await writer.removeEmptyDir("Triya Board/file")).toBe(false);
    expect(await writer.removeEmptyDir("Triya Board/Q")).toBe(true);
    expect(await writer.removeEmptyDir("Triya Board/none")).toBe(true);
    expect([...contents(root).files.keys()].sort()).toEqual([
      "Triya Board/P/mine.txt",
      "Triya Board/file",
    ]);
  });

  it("leaves no empty file behind when a new file's write fails", async () => {
    const root = new MemoryFolder("Documents", { failWrite: (path) => path.endsWith("b.pdf") });
    const writer = createDirectoryWriter(root);
    await expect(writer.writeFile("Triya Board/b.pdf", new Uint8Array([1]))).rejects.toThrow();
    expect([...contents(root).files.keys()]).toEqual([]);
  });
});
