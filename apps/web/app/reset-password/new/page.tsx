import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { words } from "../../../lib/words.ts";
import { NewPasswordForm } from "./new-password-form.tsx";

export const generateMetadata = async () => ({
  title: (await words()).account.resetTitle,
});

/** After the link in the email. Whether its code works shows when someone saves. */
export default async function NewPasswordPage() {
  const { account, common } = await words();
  return (
    <PageFrame title={account.resetTitle}>
      <NeedsScript
        otherwise={
          <Message>
            <p>{common.needsScript}</p>
          </Message>
        }
      >
        <NewPasswordForm />
      </NeedsScript>
    </PageFrame>
  );
}
