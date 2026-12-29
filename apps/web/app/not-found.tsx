import { Message } from "../components/message.tsx";
import { PageFrame } from "../components/page-frame.tsx";
import { TextLink } from "../components/text-link.tsx";
import { words } from "../lib/words.ts";

export const generateMetadata = async () => ({
  title: (await words()).common.notFound,
});

export default async function NotFound() {
  const { common, nav } = await words();
  return (
    <PageFrame title={common.notFound}>
      <Message>
        <p>{common.noPage}</p>
        <TextLink href="/">{nav.allConcerts}</TextLink>
      </Message>
    </PageFrame>
  );
}
