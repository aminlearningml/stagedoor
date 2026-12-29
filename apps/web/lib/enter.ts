import { startGuest } from "./hold.ts";
import { sendChange, type ChangeAnswer } from "./send-change.ts";

/**
 * Signs in or up, from the browser. First it makes sure that this browser has a guest, because
 * the backend then knows the account of this guest: also for what someone buys after signing out.
 */
export async function enter(
  way: "sign-in" | "sign-up",
  input: object,
): Promise<ChangeAnswer> {
  const guest = await startGuest();
  if (guest.code) return guest;
  return sendChange(`/api/account/${way}`, input);
}
