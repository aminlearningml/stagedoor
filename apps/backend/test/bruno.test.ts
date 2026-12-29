import { buildSchema, parse, validate } from "graphql";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { listQueries, queryIn } from "../local/list-queries.ts";

describe("the queries of the Bruno collection", () => {
  const { known, unreadable } = listQueries(
    fileURLToPath(new URL("../../../bruno", import.meta.url)),
  );

  it("all fit the contract of the API", () => {
    const schema = buildSchema(
      readFileSync(new URL("../schema.graphql", import.meta.url), "utf8"),
    );
    const problems = Object.values(known).flatMap((query) =>
      validate(schema, parse(query)).map((problem) => problem.message),
    );
    expect(unreadable).toEqual([]);
    expect(Object.keys(known)).not.toHaveLength(0);
    expect(problems).toEqual([]);
  });

  it("are read as Bruno reads them, also after a save on Windows", () => {
    const file = [
      "graphql:",
      "  body:",
      "    query: |-",
      "      query A {",
      "        b",
      "",
      "        c",
      "      }",
      "    variables: '{}'",
    ];
    const query = "query A {\n  b\n\n  c\n}";
    expect(queryIn(file.join("\n"))).toBe(query);
    expect(queryIn(file.join("\r\n"))).toBe(query);
  });

  it("are missing in a request that isn't GraphQL", () => {
    expect(queryIn("http:\n  method: POST")).toBeNull();
  });

  it("stop with an error when we can't read them", () => {
    expect(() => queryIn('graphql:\n  body:\n    query: "{ a }"')).toThrow(
      "not a block",
    );
  });
});
