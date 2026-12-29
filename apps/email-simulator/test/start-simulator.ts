import { mkdtempSync, rmSync } from "node:fs";
import {
  createServer as createHttpServer,
  type IncomingHttpHeaders,
} from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createReporter } from "../src/reporter.ts";
import { createServer } from "../src/server.ts";
import { openStore } from "../src/store.ts";

export const secret = `whsec_${Buffer.from("a secret for the tests").toString("base64")}`;

/** The simulator with a clock that a test moves, and a backend that takes its reports. */
export async function startSimulator() {
  const folder = mkdtempSync(join(tmpdir(), "emails-"));
  const file = join(folder, "emails");
  const received: { headers: IncomingHttpHeaders; body: string }[] = [];
  let time = Date.parse("2027-07-10T18:00:00Z");
  const now = () => time;
  let answer: number | "silence" = 204;

  const backend = createHttpServer((request, response) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", () => {
      received.push({ headers: request.headers, body });
      if (answer !== "silence") response.writeHead(answer).end();
    });
  }).listen(0, "127.0.0.1");
  await new Promise((resolve) => backend.once("listening", resolve));
  const reportUrl = `http://127.0.0.1:${(backend.address() as AddressInfo).port}`;

  const open = () => {
    const store = openStore(file);
    const reporter = createReporter({
      store,
      url: reportUrl,
      secret,
      now,
      timeoutMs: 200,
    });
    const server = createServer({ store, now }).listen(0);
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return { store, reporter, server, url };
  };
  let running = open();
  const shut = () => {
    running.server.close();
    running.server.closeAllConnections();
    running.store.close();
  };

  return {
    file,
    received,
    url: () => running.url,
    now,
    wait: (milliseconds: number) => (time += milliseconds),
    /** How the backend answers a report from now on. */
    backendAnswers: (status: number | "silence") => (answer = status),
    report: () => running.reporter.run(),

    async send(id: string, changes: object = {}): Promise<number> {
      const response = await fetch(`${running.url}/emails/${id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...email, ...changes }),
      });
      return response.status;
    },

    async inbox(...ids: string[]) {
      const search = ids.map((id) => `id=${id}`).join("&");
      const response = await fetch(`${running.url}/emails?${search}`);
      const { emails } = (await response.json()) as {
        emails: Record<string, string>[];
      };
      return emails;
    },

    restart(beforeStart = () => {}) {
      shut();
      beforeStart();
      running = open();
    },

    stop() {
      shut();
      backend.close();
      backend.closeAllConnections();
      rmSync(folder, { recursive: true });
    },
  };
}

export const email = {
  to: "guest-7f3a@example.com",
  subject: "Your tickets for The Late Trams",
  html: "<p>Enjoy the concert.</p>",
  text: "Enjoy the concert.",
};
