import { Message } from "../../components/message.tsx";
import { NeedsScript } from "../../components/needs-script.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { nextPath } from "../../lib/next-path.ts";
import { countGuestOrders } from "../../lib/orders.ts";
import { words } from "../../lib/words.ts";
import { SignUpForm } from "./sign-up-form.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).account.signUpTitle,
});

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SignUpPage({ searchParams }: Props) {
  const { account, common } = await words();
  const { next } = await searchParams;
  return (
    <PageFrame title={account.signUpTitle}>
      <NeedsScript
        otherwise={
          <Message>
            <p>{common.needsScript}</p>
          </Message>
        }
      >
        <SignUpForm next={nextPath(next)} orders={await guestOrders()} />
      </NeedsScript>
    </PageFrame>
  );
}

/** We ask about the orders of this browser only when there are some. */
async function guestOrders() {
  try {
    return await countGuestOrders();
  } catch {
    return { count: 0, hasMore: false };
  }
}
