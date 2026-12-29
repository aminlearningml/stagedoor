import {
  closeSync,
  existsSync,
  fsyncSync,
  ftruncateSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";

export interface Email {
  kind: "email";
  /** Chosen by the sender. */
  id: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  dateAccepted: string;
}

/** The end of the report about an email: the backend has it, or we stopped trying. */
export interface Report {
  kind: "report";
  emailId: string;
  status: "received" | "givenUp";
}

/** Remembers its emails and which reports are done in a file, one line for each. */
export function openStore(file: string) {
  const emails = new Map<string, Email>();
  const unreported = new Map<string, Email>();
  const remember = (row: Email | Report) => {
    if (row.kind === "report") unreported.delete(row.emailId);
    else {
      emails.set(row.id, row);
      unreported.set(row.id, row);
    }
  };

  const saved = existsSync(file) ? readFileSync(file) : Buffer.alloc(0);
  // A line without its end was cut off by a crash. Nobody got an answer about it.
  let size = saved.lastIndexOf("\n") + 1;
  for (const line of saved.toString("utf8", 0, size).split("\n"))
    if (line) remember(JSON.parse(line) as Email | Report);

  const opened = openSync(file, "a");
  ftruncateSync(opened, size);

  return {
    email: (id: string) => emails.get(id),
    /** The emails whose report isn't done, the oldest first. */
    unreported: () => [...unreported.values()],

    /** On the disk first, so we never accept an email that we could forget. */
    save(row: Email | Report): void {
      const line = Buffer.from(`${JSON.stringify(row)}\n`);
      try {
        writeFileSync(opened, line); // All of it, or an error.
        fsyncSync(opened);
      } catch (error) {
        // Half a line would spoil the next one.
        ftruncateSync(opened, size);
        throw error;
      }
      size += line.length;
      remember(row);
    },

    close: () => closeSync(opened),
  };
}

export type Store = ReturnType<typeof openStore>;
