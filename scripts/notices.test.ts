import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NOTICES_FILE, noticesText, runtimePackages } from "./notices.ts";

const root = new URL("../", import.meta.url);

describe("THIRD-PARTY-NOTICES.md", () => {
  it("lists every runtime dependency with its licence, as the lockfile has them now", () => {
    const committed = readFileSync(new URL(NOTICES_FILE, root), "utf8");
    expect(committed, "run `node scripts/notices.ts` and commit the result").toBe(
      noticesText(root),
    );
  });

  it("names a licence for every package, and every direct dependency is there", () => {
    const packages = runtimePackages(root);
    for (const pkg of packages) expect(pkg.licence, pkg.name).not.toBe("");
    const manifest = JSON.parse(readFileSync(new URL("package.json", root), "utf8")) as {
      dependencies: Record<string, string>;
    };
    const direct = packages.filter((pkg) => pkg.direct).map((pkg) => pkg.name);
    expect(direct.sort()).toEqual(Object.keys(manifest.dependencies).sort());
  });
});
