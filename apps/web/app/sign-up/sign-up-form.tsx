"use client";
import { useState } from "react";
import { Button } from "../../components/button.tsx";
import { Checkbox } from "../../components/checkbox.tsx";
import { Form } from "../../components/form.tsx";
import { TextField } from "../../components/text-field.tsx";
import { TextLink } from "../../components/text-link.tsx";
import { useWords } from "../../components/visitor.tsx";
import { addressEnding, isName, nameOf } from "../../lib/email-address.ts";
import { startGuest } from "../../lib/hold.ts";
import { signInPath } from "../../lib/next-path.ts";
import { sendChange } from "../../lib/send-change.ts";
import { AccountRefusal } from "../account-refusal.tsx";
import { useChange } from "../use-change.ts";

export function SignUpForm({
  next,
  orders,
}: {
  /** A page of our own, as nextPath gives it. */
  next: string;
  /** What the guest of this browser ordered. */
  orders: { count: number; hasMore: boolean };
}) {
  const { account, common } = useWords();
  const { isPending, answer, change } = useChange();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [addsOrders, setAddsOrders] = useState(true);

  const signUp = () =>
    change(async () => {
      if (!isName(nameOf(email.trim())))
        return { code: "invalidInput", field: "email" };
      // The account keeps its emails about a new password with the guest of this browser.
      const guest = await startGuest();
      if (guest.code) return guest;
      const result = await sendChange("/api/account/sign-up", {
        name,
        email: nameOf(email.trim()) + addressEnding,
        passphrase,
        addsGuestOrders: orders.count > 0 && addsOrders,
      });
      if (result.code) return result;
      // A whole new page, so nothing stays of what the guest saw.
      window.location.assign(next);
      return undefined;
    });

  const { field } = answer;
  return (
    <>
      <Form label={account.signUpTitle} onSubmit={signUp}>
        <TextField
          label={account.name}
          autoComplete="name"
          value={name}
          onChange={setName}
          error={field === "name" ? account.fields.name : undefined}
        />
        <TextField
          label={common.madeUpEmail}
          autoComplete="username"
          ending={addressEnding}
          value={email}
          onChange={setEmail}
          error={field === "email" ? common.emailHint : undefined}
        />
        <TextField
          label={account.passwordLabel}
          type="password"
          autoComplete="new-password"
          hint={account.passwordHint}
          value={passphrase}
          onChange={setPassphrase}
          error={field === "passphrase" ? account.fields.passphrase : undefined}
        />
        {orders.count > 0 && (
          <Checkbox
            label={account.addOrders(
              orders.hasMore
                ? account.allMyOrders
                : account.myOrders(orders.count),
            )}
            isChecked={addsOrders}
            onChange={setAddsOrders}
          />
        )}
        <Button type="submit" isWide isPending={isPending}>
          {account.signUp}
        </Button>
        <AccountRefusal answer={answer} />
      </Form>
      <TextLink href={signInPath(next)}>{account.haveAccount}</TextLink>
    </>
  );
}
