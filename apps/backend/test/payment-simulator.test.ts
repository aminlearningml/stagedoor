import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it } from "vitest";
import { connectPaymentSimulator } from "../src/payment-simulator.ts";

let stop = () => {};
afterEach(() => stop());

function connect(listener: RequestListener) {
  const server = createServer(listener).listen(0);
  stop = () => {
    server.close();
    server.closeAllConnections();
  };
  const { port } = server.address() as AddressInfo;
  return connectPaymentSimulator(`http://127.0.0.1:${port}`, {
    timeoutMs: 200,
  });
}

const payment = {
  id: "pay_1",
  amountInCents: 5000,
  priceCurrency: "EUR",
  outcome: "succeed",
} as const;

it("cancels a payment that was never received", async () => {
  const asked: string[] = [];
  const provider = connect((request, response) => {
    asked.push(`${request.method} ${request.url}`);
    response.statusCode = request.method === "GET" ? 404 : 200;
    response.end('{"status":"cancelled"}');
  });
  expect(await provider.settle("pay_1")).toBe("cancelled");
  expect(asked).toEqual(["GET /payments/pay_1", "POST /payments/pay_1/cancel"]);
});

it.each([
  ["a 409", 409, '{"status":"declined"}'],
  ["a crash", 500, "{}"],
  ["an unknown status", 200, '{"status":"maybe"}'],
])("never reads %s as an answer", async (_what, status, body) => {
  const provider = connect((_request, response) => {
    response.statusCode = status;
    response.end(body);
  });
  await expect(provider.pay(payment)).rejects.toThrow("the payment simulator");
});

it("stops waiting when there is no answer", async () => {
  const provider = connect(() => {});
  await expect(provider.pay(payment)).rejects.toThrow("timeout");
});
