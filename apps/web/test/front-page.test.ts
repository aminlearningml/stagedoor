import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const answer = () =>
  Promise.resolve(
    Response.json({
      data: { musicEvents: { musicEvents: [], nextCursor: null } },
    }),
  );

/** A list that has kept nothing yet, and a backend that answers. */
async function fresh() {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01") });
  // The memory takes its clock when it is made, so it is made after the fake one.
  vi.resetModules();
  vi.stubEnv("BACKEND_URL", "http://backend");
  return {
    ...(await import("../lib/concert-list.ts")),
    fetch: vi.spyOn(globalThis, "fetch").mockImplementation(answer),
  };
}

describe("the list of concerts", () => {
  it("keeps its first page for 10 seconds and no longer", async () => {
    const { findConcerts, fetch } = await fresh();
    await findConcerts("", undefined);
    vi.advanceTimersByTime(9_999);
    await findConcerts("", undefined);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await findConcerts("", undefined);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a search", "paradiso", undefined],
    ["a later page", "", "cursor"],
  ])("doesn't keep %s", async (_what, search, after) => {
    const { findConcerts, fetch } = await fresh();
    await findConcerts(search, after);
    await findConcerts(search, after);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("asks again right after the backend didn't answer", async () => {
    const { findConcerts, fetch } = await fresh();
    fetch.mockRejectedValueOnce(new Error("no answer"));
    await expect(findConcerts("", undefined)).rejects.toThrow();
    await expect(findConcerts("", undefined)).resolves.toMatchObject({
      musicEvents: [],
    });
  });
});
