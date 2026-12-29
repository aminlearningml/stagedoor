"use client";
import { Button } from "../../components/button.tsx";
import { useWords } from "../../components/visitor.tsx";
import { sendChange } from "../../lib/send-change.ts";
import { AccountRefusal } from "../account-refusal.tsx";
import { useChange } from "../use-change.ts";

export function SignOut() {
  const { account } = useWords();
  const { isPending, answer, change } = useChange();

  const signOut = () =>
    change(async () => {
      const result = await sendChange("/api/account/sign-out");
      if (result.code) return result;
      // A whole new page, so nothing stays of what this account saw.
      window.location.assign("/");
      return undefined;
    });

  return (
    <>
      <Button variant="secondary" isPending={isPending} onPress={signOut}>
        {account.signOut}
      </Button>
      <AccountRefusal answer={answer} />
    </>
  );
}
