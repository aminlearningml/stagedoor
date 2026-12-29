import { describe, expect, it } from "vitest";
import { readId, withReadableIds, writeId } from "../src/ids.ts";

const uuid = "0198c2f0-7b3e-7cc3-98a5-b0d1f2a3c4d5";
const readable = "con_0198c2f07b3e7cc398a5b0d1f2a3c4d5";
const name = () => "Night";

describe("a readable ID", () => {
  it("starts with its prefix, and leads back to the same row", () => {
    expect(writeId("MusicEvent", uuid)).toBe(readable);
    expect(readId("MusicEvent", readable)).toBe(uuid);
  });

  it.each([
    ["of another table", readable.replace("con", "ord")],
    ["without a prefix", readable.replace("con_", "")],
    ["as the database writes it", uuid],
    ["with hyphens", `con_${uuid}`],
    ["with capitals", "con_0198C2F07B3E7CC398A5B0D1F2A3C4D5"],
    ["that is too short", readable.slice(0, -1)],
    ["that is too long", `${readable}0`],
    ["with a line break after it", `${readable}\n`],
    ["that is empty", ""],
  ])("is refused when it is one %s", (_what, id) => {
    expect(readId("MusicEvent", id)).toBeUndefined();
  });

  it("is given to every type with an id, and keeps its other fields", () => {
    const all = withReadableIds(
      "type MusicEvent { id: ID! name: String! } type Page { size: Int }",
      { MusicEvent: { name } },
    ) as Record<string, Record<string, (row: object) => unknown>>;
    expect(all["MusicEvent"]?.["id"]?.({ id: uuid })).toBe(readable);
    expect(all["MusicEvent"]?.["name"]).toBe(name);
    expect(all["Page"]).toBeUndefined();
  });

  it("can't be forgotten for a new type", () => {
    expect(() => withReadableIds("type Poster { id: ID! }", {})).toThrow(
      "Poster",
    );
  });
});
