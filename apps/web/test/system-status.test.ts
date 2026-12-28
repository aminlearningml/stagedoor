import { afterEach, expect, it, vi } from "vitest";
import { systemStatus } from "../lib/system-status.ts";

afterEach(() => vi.restoreAllMocks());

it("shows what the backend says about each part", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      data: { systemParts: [{ name: "database", works: false }] },
    }),
  );
  const parts = await systemStatus("http://backend");
  expect(parts.map((part) => [part.label, part.status])).toEqual([
    ["Web app", "works"],
    ["Backend", "works"],
    ["Database", "broken"],
    ["Worker", "unknown"],
    ["Payment simulator", "unknown"],
    ["Email simulator", "unknown"],
  ]);
});

it("says that the backend doesn't work when it gives no answer", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(globalThis, "fetch").mockRejectedValue(
    new Error("connection refused"),
  );
  const parts = await systemStatus("http://backend");
  expect(parts[1]).toEqual({ label: "Backend", status: "broken" });
  expect(parts.slice(2).every((part) => part.status === "unknown")).toBe(true);
});

it("logs the code when the backend refuses the question", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json(
      { errors: [{ extensions: { code: "invalidInput" } }] },
      { status: 400 },
    ),
  );
  const parts = await systemStatus("http://backend");
  expect(parts[1]?.status).toBe("broken");
  expect(log).toHaveBeenCalledWith(
    expect.stringContaining('"status":400,"code":"invalidInput"'),
  );
});
