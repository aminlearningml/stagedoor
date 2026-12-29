"use client";
import { useState } from "react";
import { Button } from "../../../components/button.tsx";
import { Form } from "../../../components/form.tsx";
import { TextField } from "../../../components/text-field.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { useWords } from "../../../components/visitor.tsx";
import { sendChange } from "../../../lib/send-change.ts";
import { AccountRefusal } from "../../account-refusal.tsx";
import { useChange } from "../../use-change.ts";

export function NewPasswordForm() {
  const { account } = useWords();
  const { isPending, answer, change } = useChange();
  const [passphrase, setPassphrase] = useState("");

  const save = () =>
    change(async () => {
      const result = await sendChange("/reset-password/save", {
        newPassphrase: passphrase,
      });
      if (result.code) return result;
      window.location.assign("/sign-in?changed");
      return undefined;
    });

  return (
    <Form label={account.resetTitle} onSubmit={save}>
      <TextField
        label={account.new}
        type="password"
        autoComplete="new-password"
        hint={account.newHint}
        value={passphrase}
        onChange={setPassphrase}
        error={answer.field ? account.fields.passphrase : undefined}
      />
      <Button type="submit" isWide isPending={isPending}>
        {account.save}
      </Button>
      <AccountRefusal answer={answer}>
        {answer.code === "linkExpired" && (
          <TextLink href="/forgot-password">{account.newLink}</TextLink>
        )}
      </AccountRefusal>
    </Form>
  );
}
