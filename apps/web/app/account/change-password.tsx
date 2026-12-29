"use client";
import { useState } from "react";
import { Button } from "../../components/button.tsx";
import { Form } from "../../components/form.tsx";
import { Message } from "../../components/message.tsx";
import { TextField } from "../../components/text-field.tsx";
import { useWords } from "../../components/visitor.tsx";
import { sendChange } from "../../lib/send-change.ts";
import { AccountRefusal } from "../account-refusal.tsx";
import { useChange } from "../use-change.ts";

export function ChangePassword() {
  const { account } = useWords();
  const { isPending, answer, change } = useChange();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [isChanged, setIsChanged] = useState(false);

  const save = () =>
    change(async () => {
      setIsChanged(false);
      const result = await sendChange("/api/account/password", {
        currentPassphrase: current,
        newPassphrase: next,
      });
      if (result.code === "signInFailed")
        return { ...result, field: "currentPassphrase" };
      if (result.code) return result;
      setIsChanged(true);
      setCurrent("");
      setNext("");
      return undefined;
    });

  return (
    <>
      <h2>{account.changeTitle}</h2>
      <Form label={account.changeTitle} onSubmit={save}>
        <TextField
          label={account.current}
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={setCurrent}
          error={
            answer.field === "currentPassphrase"
              ? account.refused["currentWrong"]
              : undefined
          }
        />
        <TextField
          label={account.new}
          type="password"
          autoComplete="new-password"
          hint={account.passwordHint}
          value={next}
          onChange={setNext}
          error={
            answer.field === "newPassphrase"
              ? account.fields.passphrase
              : undefined
          }
        />
        <Button type="submit" variant="secondary" isWide isPending={isPending}>
          {account.change}
        </Button>
        {isChanged && (
          <Message isAlert>
            <p>{account.changed}</p>
          </Message>
        )}
        <AccountRefusal answer={answer} />
      </Form>
    </>
  );
}
