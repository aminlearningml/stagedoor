import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Rules D1 and D3 of docs/design/design-guide.md.
const web = fileURLToPath(new URL("..", import.meta.url));
const tokens = join("styles", "tokens.css");

const colour =
  /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\b(?:rgb|hsl|oklch|oklab|lab|lch)a?\(/i;
const size =
  /(?<![\w.])(?<![a-z]-)(?!1px\b)\d*\.?\d+(?:px|rem|em|pt|ch|vh|vw)\b/i;

export function problems(file: string, text: string): string[] {
  const found: string[] = [];
  if (file !== tokens && colour.test(text))
    found.push(`D1: ${file} has a colour code`);
  if (file !== tokens && file.endsWith(".css") && size.test(text)) {
    found.push(`D1: ${file} has its own size`);
  }
  if (
    !file.startsWith("components") &&
    /["'](@react-aria\/|react-aria(-components)?)["'/]/.test(text)
  ) {
    found.push(`D3: ${file} imports React Aria`);
  }
  return found;
}

const sources = ["app", "components", "lib", "styles"].flatMap((folder) =>
  readdirSync(join(web, folder), { recursive: true, encoding: "utf8" })
    .filter((name) => /\.(css|tsx?)$/.test(name))
    .map((name) => join(folder, name)),
);

describe("the design rules", () => {
  it("are followed by every file of the web app", () => {
    const found = sources.flatMap((file) =>
      problems(
        relative(web, join(web, file)),
        readFileSync(join(web, file), "utf8"),
      ),
    );
    expect(found).toEqual([]);
  });

  it.each([
    ["a colour code", "components/a.module.css", "color: #fff;"],
    ["a negative size", "components/a.module.css", "margin: -4px;"],
    ["a size", "components/a.module.css", "padding: 12px;"],
    ["React Aria in a page", "app/page.tsx", 'from "react-aria-components";'],
  ])("catch %s", (_what, file, text) => {
    expect(problems(file, text)).toHaveLength(1);
  });

  it("allow 1px lines and tokens", () => {
    const css =
      "border: 1px solid var(--line); margin: 0 auto var(--space-16);";
    expect(problems("components/a.module.css", css)).toEqual([]);
  });
});
