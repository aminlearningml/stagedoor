import { describe, expect, it, vi } from "vitest";
import { formatError } from "../src/errors.ts";

describe("an error", () => {
  it("shows nothing about our code when something breaks", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const shown = formatError(
      {
        message: "select * from users",
        extensions: { code: "INTERNAL_SERVER_ERROR" },
      },
      new Error("select * from users"),
    );
    expect(shown).toEqual({
      message: "Something went wrong",
      extensions: { code: "internal" },
    });
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("keeps a code of ours and its sentence", () => {
    const error = {
      message: "You may not do this",
      extensions: { code: "forbidden" },
    };
    expect(formatError(error, new Error())).toEqual(error);
  });

  it("names the field that is wrong, and nothing else", () => {
    const shown = formatError(
      {
        message: "Use each name once",
        extensions: {
          code: "invalidInput",
          field: "offers.1.name",
          stacktrace: ["our code"],
        },
      },
      new Error(),
    );
    expect(shown.extensions).toEqual({
      code: "invalidInput",
      field: "offers.1.name",
    });
  });

  it("calls a request we can't accept invalid input", () => {
    const shown = formatError(
      {
        message: 'Variable "$id" got 5',
        extensions: { code: "BAD_USER_INPUT" },
      },
      new Error(),
    );
    expect(shown.extensions).toEqual({ code: "invalidInput" });
  });
});
