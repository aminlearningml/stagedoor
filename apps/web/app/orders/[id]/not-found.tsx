import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { isGuestHere } from "../../../lib/session.ts";
import { words } from "../../../lib/words.ts";

// The same for a wrong address and for the order of someone else.
export default async function OrderNotFound() {
  const { common, nav, order } = await words();
  return (
    <PageFrame title={common.notFound}>
      <Message>
        <p>{(await isGuest()) ? order.notFound : order.notFoundAccount}</p>
        <TextLink href="/orders">{nav.myTickets}</TextLink>
      </Message>
    </PageFrame>
  );
}

async function isGuest(): Promise<boolean> {
  try {
    return await isGuestHere();
  } catch {
    return true;
  }
}
