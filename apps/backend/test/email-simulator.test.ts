import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it } from "vitest";
import { connectEmailSimulator } from "../src/email-simulator.ts";

let stop = () => {};
afterEach(() => stop());

function connect(listener: RequestListener) {
  const server = createServer(listener).listen(0);
  stop = () => {
    server.close();
    server.closeAllConnections();
  };
  const { port } = server.address() as AddressInfo;
  return connectEmailSimulator(`http://127.0.0.1:${port}`, {
    timeoutMs: 200,
  });
}

const email = {
  to: "guest-7f3a@example.com",
  subject: "Your tickets",
  html: "<p>Your tickets</p>",
  text: "Your tickets",
};

it("sends an email under its own ID", async () => {
  const asked: string[] = [];
  let sent = "";
  const provider = connect((request, response) => {
    asked.push(`${request.method} ${request.url}`);
    request.on("data", (part: Buffer) => (sent += part.toString()));
    request.on("end", () => response.end('{"status":"accepted"}'));
  });
  await provider.send("msg_1-1", email);
  expect(asked).toEqual(["PUT /emails/msg_1-1"]);
  expect(JSON.parse(sent)).toEqual(email);
});

it("asks only for the emails with these IDs", async () => {
  const asked: string[] = [];
  const provider = connect((request, response) => {
    asked.push(`${request.method} ${request.url}`);
    response.end('{"emails":[]}');
  });
  expect(await provider.findDelivered(["msg_1-1", "msg_2-1"])).toEqual([]);
  expect(await provider.findDelivered([])).toEqual([]);
  expect(asked).toEqual(["GET /emails?id=msg_1-1&id=msg_2-1"]);
});

it.each([
  ["a refusal", 400],
  ["a crash", 500],
])("never reads %s as accepted", async (_what, status) => {
  const provider = connect((_request, response) => {
    response.statusCode = status;
    response.end("{}");
  });
  await expect(provider.send("msg_1-1", email)).rejects.toThrow(
    "the email simulator",
  );
});

it("stops waiting when there is no answer", async () => {
  const provider = connect(() => {});
  await expect(provider.send("msg_1-1", email)).rejects.toThrow("timeout");
});
