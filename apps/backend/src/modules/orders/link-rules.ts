// What the links of organisers and of customers have in common.
import { refusal, wrongField } from "../../errors.ts";

export const linkDays = 7;

export const linkExpired = () =>
  refusal("linkExpired", "This link doesn't work any more");

/** Still open and not past its time. */
export const isOpen = (
  row: { invitationStatus: string; expires: Date },
  now: Date,
) => row.invitationStatus === "open" && row.expires > now;

export const checkLabel = (label: string): string => {
  const text = label.trim();
  if (text.length < 1 || text.length > 40 || text.includes("\0"))
    throw wrongField("label", "Use 1 to 40 characters");
  return text;
};
