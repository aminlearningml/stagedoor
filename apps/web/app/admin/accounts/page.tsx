import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { words } from "../../../lib/words.ts";
import { AdminFrame, allowed, findAdmin } from "../frame.tsx";
import { Search } from "./search.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).admin.find.title,
});

export default async function FindPage() {
  const work = await findAdmin("find");
  const { t } = work;
  const title = t.admin.find.title;
  if (!allowed(work)) return <AdminFrame work={work} title={title} />;
  return (
    <AdminFrame work={work} title={title}>
      <NeedsScript
        otherwise={
          <Message>
            <p>{t.common.needsScript}</p>
          </Message>
        }
      >
        <Search mayBlock={work.may("User.block")} />
      </NeedsScript>
    </AdminFrame>
  );
}
