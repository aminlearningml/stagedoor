"use client";
import { useState } from "react";
import { Button } from "../../components/button.tsx";
import { Form } from "../../components/form.tsx";
import { Message } from "../../components/message.tsx";
import { TextField } from "../../components/text-field.tsx";
import { TextLink } from "../../components/text-link.tsx";
import { useWords } from "../../components/visitor.tsx";
import { addressEnding, isName, nameOf } from "../../lib/email-address.ts";
import { sendChange } from "../../lib/send-change.ts";
import { AccountRefusal } from "../account-refusal.tsx";
import { useChange } from "../use-change.ts";

/** Asks for the link. It says the same for every address, also one without an account. */
export function LinkForm() {
  const { account, common, confirmation } = useWords();
  const { isPending, answer, change } = useChange();
  const [email, setEmail] = useState("");
  const [isSent, setIsSent] = useState(false);

  const send = () =>
    change(async () => {
      setIsSent(false);
      const name = nameOf(email.trim());
      if (!isName(name)) return { code: "invalidInput", field: "email" };
      const result = await sendChange("/api/account/password-link", {
        email: name + addressEnding,
      });
      setIsSent(!result.code);
      return result;
    });

  return (
    <Form label={account.resetTitle} onSubmit={send}>
      <TextField
        label={common.email}
        autoComplete="username"
        ending={addressEnding}
        value={email}
        onChange={setEmail}
        error={answer.field ? common.emailHint : undefined}
      />
      <Button type="submit" isWide isPending={isPending}>
        {account.sendLink}
      </Button>
      {isSent && (
        <Message isAlert>
          <p>{account.linkSent}</p>
          <TextLink href="/inbox">{confirmation.openInbox}</TextLink>
        </Message>
      )}
      <AccountRefusal answer={answer} />
    </Form>
  );
}
