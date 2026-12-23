import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { licensesText, packageFolder } from "./third-party-licenses.ts";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "licenses-"));
});
afterEach(() => rmSync(root, { recursive: true }));

function add(name: string, license: string | undefined, files: Record<string, string>) {
  const folder = join(root, "node_modules", name);
  mkdirSync(join(folder, "dist"), { recursive: true });
  writeFileSync(join(folder, "package.json"), JSON.stringify({ name, version: "1.0.0", license }));
  for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, file), text);
  return folder;
}

describe("packageFolder", () => {
  it("finds the package of a module, past a package.json that only sets the module type", () => {
    const folder = add("@scope/a", "MIT", { "dist/package.json": '{"type":"module"}' });
    expect(packageFolder(`\0${folder}/dist/index.js?commonjs-module`)).toBe(folder);
  });

  it("leaves out the app's own modules and those that are no file", () => {
    expect(packageFolder("/app/src/main.tsx")).toBeNull();
    expect(packageFolder("\0virtual:pwa-register")).toBeNull();
  });
});

describe("licensesText", () => {
  it("has every notice of a package, each package once, in order", () => {
    const b = add("b", "Apache-2.0", { LICENSE: "The Apache text", NOTICE: "Made by B" });
    const a = add("a", "MIT", { "license.md": "Copyright A" });
    const text = licensesText([b, a, b]);
    expect(text).toContain("a 1.0.0 (MIT)\n\nCopyright A");
    expect(text).toContain("b 1.0.0 (Apache-2.0)\n\nThe Apache text\n\nMade by B");
    expect(text.indexOf("a 1.0.0")).toBeLessThan(text.indexOf("b 1.0.0"));
    expect(text.split("b 1.0.0")).toHaveLength(2);
  });

  it("stops on a license nobody has looked at, on none, and on a missing text", () => {
    const folders = [
      add("c", "SSPL-1.0", { LICENSE: "x" }),
      add("d", undefined, { LICENSE: "x" }),
      add("e", "MIT", {}),
    ];
    expect(() => licensesText(folders)).toThrow(
      /c 1\.0\.0: license SSPL-1\.0\nd 1\.0\.0: license undefined\ne 1\.0\.0: no license text/,
    );
  });
});
