import { Message } from "../../components/message.tsx";
import { NeedsScript } from "../../components/needs-script.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { words } from "../../lib/words.ts";
import { LinkForm } from "./link-form.tsx";

export const generateMetadata = async () => ({
  title: (await words()).account.resetTitle,
});

export default async function ForgotPasswordPage() {
  const { account, common } = await words();
  return (
    <PageFrame title={account.resetTitle}>
      <p>{account.resetText}</p>
      <NeedsScript
        otherwise={
          <Message>
            <p>{common.needsScript}</p>
          </Message>
        }
      >
        <LinkForm />
      </NeedsScript>
    </PageFrame>
  );
}
