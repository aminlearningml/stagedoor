import type { RequestHandler } from "express";
import { createHash, timingSafeEqual } from "node:crypto";

const digest = (text: string) => createHash("sha256").update(text).digest();

/**
 * Lets only the web app in. The key says which program is calling, and gives no rights over
 * anyone's data (ADR-006).
 */
export function onlyWithAppKey(appKey: string): RequestHandler {
  const expected = digest(appKey);
  return (request, response, next) => {
    // Hashes have the same length, and comparing them takes the same time for every wrong key.
    if (timingSafeEqual(digest(request.get("x-app-key") ?? ""), expected)) {
      next();
      return;
    }
    response.status(401).json({
      errors: [
        {
          message: "The app key is missing or wrong",
          extensions: { code: "unauthenticated" },
        },
      ],
    });
  };
}
