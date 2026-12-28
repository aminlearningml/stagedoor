import express from "express";

export function createServer() {
  const app = express();
  app.disable("x-powered-by");
  app.get("/health", (_request, response) => {
    response.send("ok");
  });
  return app;
}
