import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { openStore, type Email } from "../src/store.ts";

vi.mock("node:fs", { spy: true });

const email = (id: string): Email => ({
  kind: "email",
  id,
  to: "guest-7f3a@example.com",
  subject: "Your tickets",
  html: "<p>Enjoy</p>",
  text: "Enjoy",
  dateAccepted: "2027-07-10T18:00:00.000Z",
});

it("forgets an email that didn't fit on the disk, and keeps the next one", () => {
  const folder = fs.mkdtempSync(join(tmpdir(), "emails-"));
  const file = join(folder, "emails");
  const store = openStore(file);
  store.save(email("msg_1-1"));
  vi.mocked(fs.writeFileSync).mockImplementationOnce((opened) => {
    fs.writeSync(opened as number, '{"kind":"em');
    throw new Error("no space left");
  });
  expect(() => store.save(email("msg_2-1"))).toThrow("no space left");
  expect(store.email("msg_2-1")).toBeUndefined();
  store.save(email("msg_3-1"));
  store.close();

  const reopened = openStore(file);
  expect(reopened.unreported().map(({ id }) => id)).toEqual([
    "msg_1-1",
    "msg_3-1",
  ]);
  reopened.close();
  fs.rmSync(folder, { recursive: true });
});
