import { Message } from "../../components/message.tsx";
import { NeedsScript } from "../../components/needs-script.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { findDemoAccounts } from "../../lib/accounts.ts";
import { nextPath } from "../../lib/next-path.ts";
import { words } from "../../lib/words.ts";
import { SignInForm } from "./sign-in-form.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).account.signInTitle,
});

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SignInPage({ searchParams }: Props) {
  const { account, common } = await words();
  const { next, changed } = await searchParams;
  return (
    <PageFrame title={account.signInTitle}>
      {changed !== undefined && (
        <Message>
          <p>{account.passwordChanged}</p>
        </Message>
      )}
      {next !== undefined && <p>{account.signInToContinue}</p>}
      <NeedsScript
        otherwise={
          <Message>
            <p>{common.needsScript}</p>
          </Message>
        }
      >
        <SignInForm next={nextPath(next)} demoAccounts={await demoAccounts()} />
      </NeedsScript>
    </PageFrame>
  );
}

/** Their passwords are public on purpose. Without them, someone can still sign in. */
async function demoAccounts() {
  try {
    return await findDemoAccounts();
  } catch {
    return [];
  }
}
