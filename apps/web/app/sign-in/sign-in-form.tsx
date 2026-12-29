"use client";
import { useState } from "react";
import { Button } from "../../components/button.tsx";
import { Form } from "../../components/form.tsx";
import { ItemCard, ItemCards } from "../../components/item-card.tsx";
import { LinkRow } from "../../components/link-row.tsx";
import { TextField } from "../../components/text-field.tsx";
import { TextLink } from "../../components/text-link.tsx";
import { useWords } from "../../components/visitor.tsx";
import type { DemoAccount } from "../../lib/accounts.ts";
import { addressEnding } from "../../lib/email-address.ts";
import { startGuest } from "../../lib/hold.ts";
import { sendChange } from "../../lib/send-change.ts";
import { AccountRefusal } from "../account-refusal.tsx";
import { useChange } from "../use-change.ts";

export function SignInForm({
  next,
  demoAccounts,
}: {
  /** A page of our own, as nextPath gives it. */
  next: string;
  demoAccounts: DemoAccount[];
}) {
  const { account, common } = useWords();
  const { isPending, answer, change } = useChange();
  const [email, setEmail] = useState("");
  const [passphrase, setPassphrase] = useState("");

  const signIn = (input: { email: string; passphrase: string }, to: string) =>
    change(async () => {
      // This browser then knows the account, also for what someone buys after signing out.
      const guest = await startGuest();
      if (guest.code) return guest;
      const result = await sendChange("/api/account/sign-in", input);
      if (result.code) return result;
      // A whole new page, so nothing stays of what the last visitor saw.
      window.location.assign(to);
      return undefined;
    });

  return (
    <>
      <Form
        label={account.signInTitle}
        onSubmit={() => {
          const typed = email.trim();
          // Every address here ends the same, so only the first part is enough.
          signIn(
            {
              email: typed.includes("@") ? typed : typed + addressEnding,
              passphrase,
            },
            next,
          );
        }}
      >
        <TextField
          label={common.email}
          autoComplete="username"
          value={email}
          onChange={setEmail}
        />
        <TextField
          label={account.passwordLabel}
          type="password"
          autoComplete="current-password"
          value={passphrase}
          onChange={setPassphrase}
        />
        <Button type="submit" isWide isPending={isPending}>
          {account.signIn}
        </Button>
        <AccountRefusal answer={answer} />
      </Form>
      <LinkRow>
        <TextLink href={`/sign-up?${new URLSearchParams({ next })}`}>
          {account.createLink}
        </TextLink>
        <TextLink href="/forgot-password">{account.forgotLink}</TextLink>
      </LinkRow>
      {demoAccounts.length > 0 && (
        <>
          <h2>{account.demoTitle}</h2>
          <p>{account.demoNote}</p>
          <ItemCards label={account.demoTitle}>
            {demoAccounts.map((one) => (
              <ItemCard
                key={one.email}
                name={one.name}
                detail={account.works(
                  account.roles[one.roleName] ?? one.roleName,
                  one.organizer.name,
                )}
              >
                <Button
                  variant="secondary"
                  label={account.demoLabel(one.name)}
                  isPending={isPending}
                  onPress={() =>
                    signIn(
                      { email: one.email, passphrase: one.passphrase },
                      // A demo account is for the side of an organiser.
                      next.startsWith("/dashboard") ? next : "/account",
                    )
                  }
                >
                  {account.demoAction}
                </Button>
              </ItemCard>
            ))}
          </ItemCards>
        </>
      )}
    </>
  );
}
