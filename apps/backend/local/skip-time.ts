// Lets you see in seconds what normally takes minutes. It changes the times of one order or one
// concert in the database, and asks the worker to do the work of every minute now. Only compose.yaml starts it.
import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import pg from "pg";
import { onlyWithAppKey } from "../src/app-key.ts";
import { required } from "../src/config.ts";

const database = new pg.Pool({
  connectionString: required("DATABASE_URL"),
  max: 2,
});

const changes = new Map([
  // Even an order with an open payment loses its tickets, 5 minutes after its time is up.
  [
    "end-hold",
    `update "Reservation" set expires = now() - interval '6 minutes'
     where "orderId" = $1::uuid and "reservationStatus" = 'hold'`,
  ],
  // After a move the money goes back at once for 14 days.
  [
    "end-return-window",
    `update "MusicEventChange" set "refundDeadlineDate" = now() - interval '1 minute'
     where "musicEventId" = (select "musicEventId" from "Order" where id = $1::uuid)
       and "refundDeadlineDate" is not null`,
  ],
  // The worker asks what happened to a payment after 1 minute.
  [
    "age-payment",
    `update "Payment" set "dateCreated" = now() - interval '2 minutes'
     where "orderId" = $1::uuid and "paymentStatus" = 'open'`,
  ],
]);

const skip: RequestHandler<{ id: string; change: string }> = async (
  request,
  response,
) => {
  const uuid = /^ord_([0-9a-f]{32})$/.exec(request.params.id)?.[1];
  const change = changes.get(request.params.change);
  if (!uuid || !change) {
    response
      .status(404)
      .json({ message: "Use end-hold, age-payment or end-return-window" });
    return;
  }
  const { rowCount } = await database.query(change, [uuid]);
  if (!rowCount) {
    response.status(409).json({
      message:
        "This order has nothing to skip. Maybe the worker was first: start the folder again",
    });
    return;
  }
  await database.query(`insert into pgboss.job (name) values ('finishOrders')`);
  response.json({ message: "Done. The worker looks at it now" });
};

// An organiser is paid 7 days after the concert.
const endConcert: RequestHandler<{ id: string }> = async (
  request,
  response,
) => {
  const uuid = /^con_([0-9a-f]{32})$/.exec(request.params.id)?.[1];
  const { rowCount } = uuid
    ? await database.query(
        `update "MusicEvent" set "startDate" = now() - interval '8 days', "doorTime" = null, "endDate" = null
         where id = $1::uuid and "createdByUserId" is not null`,
        [uuid],
      )
    : { rowCount: 0 };
  if (!rowCount) {
    response.status(404).json({ message: "Use the ID of a concert of yours" });
    return;
  }
  await database.query(`insert into pgboss.job (name) values ('makePayouts')`);
  response.json({ message: "Done. The worker looks at it now" });
};

const app = express();
app.disable("x-powered-by");
app.get("/health", (_request, response) => {
  response.send("ok");
});
// The key keeps out other websites that you have open: a browser doesn't let them send it.
app.use(onlyWithAppKey(required("WEB_APP_KEY")));
// Express 5 passes on an error of an async handler by itself, and this rule doesn't know that.
// oxlint-disable-next-line oxc/no-async-endpoint-handlers
app.post("/orders/:id/:change", skip);
// oxlint-disable-next-line oxc/no-async-endpoint-handlers
app.post("/concerts/:id/end", endConcert);
const requestError: ErrorRequestHandler = (
  error,
  _request,
  response,
  _next,
) => {
  console.error(error);
  response.status(500).json({ message: "Something went wrong" });
};
app.use(requestError);

const server = app.listen(4010, (error) => {
  if (error) throw error;
});
process.once("SIGTERM", () => server.close(() => void database.end()));
