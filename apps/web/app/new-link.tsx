"use client";
import { useSyncExternalStore } from "react";
import { Message } from "../components/message.tsx";
import { TextField } from "../components/text-field.tsx";
import { useWords } from "../components/visitor.tsx";
import { CopyLink } from "./copy-link.tsx";

const never = () => () => {};

/** A link that someone just made. Its code is only here, so it is gone with the page. */
export function NewLink({
  path,
  code,
  name,
}: {
  /** Where the link leads, such as "/join". */
  path: string;
  code: string;
  /** For whom it is. */
  name: string;
}) {
  const { share } = useWords();
  const address = `${path}?${new URLSearchParams({ code })}`;
  const origin = useSyncExternalStore(
    never,
    () => window.location.origin,
    () => "",
  );
  return (
    <Message isAlert>
      <h2>{share.newLink(name)}</h2>
      <p>{share.once}</p>
      <TextField label={share.link} value={origin + address} isReadOnly />
      <CopyLink path={address} variant="primary" />
    </Message>
  );
}
