import { describe, expect, it } from "vitest";
import {
  hashOfNobody,
  hashPassword,
  isPassword,
} from "../src/modules/identity/passwords.ts";

const settingsOf = (kept: string) => kept.split("$").slice(0, 4);

describe("a password hash", () => {
  it("fits only its own password", async () => {
    const kept = await hashPassword("lantern");
    expect(await isPassword("lantern", kept)).toBe(true);
    expect(await isPassword("Lantern", kept)).toBe(false);
    expect(await isPassword("", kept)).toBe(false);
  });

  it("differs each time, and keeps the settings of the RFC", async () => {
    const [one, two] = [await hashPassword("same"), await hashPassword("same")];
    expect(one).not.toBe(two);
    expect(one).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it("still works when it was made with other settings", async () => {
    // Made with the reference program: argon2id, 64 KiB, 3 rounds, 1 lane.
    const kept =
      "$argon2id$v=19$m=64,t=3,p=1$c29tZXNhbHRzb21lc2FsdA$YWTHOaBOF940qAvuZcalj0uKJAy/VlL0p541rgK3xhY";
    expect(await isPassword("password", kept)).toBe(true);
    expect(await isPassword("passwords", kept)).toBe(false);
  });

  it("of nobody costs the same as a real one, and fits nothing", async () => {
    expect(settingsOf(hashOfNobody)).toEqual(
      settingsOf(await hashPassword("real")),
    );
    expect(await isPassword("", hashOfNobody)).toBe(false);
    expect(await isPassword("real", hashOfNobody)).toBe(false);
  });
});
