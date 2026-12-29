"use client";
import { Message } from "../../components/message.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { useWords } from "../../components/visitor.tsx";

/** When the backend doesn't answer. */
export default function Unavailable() {
  const { organizer } = useWords();
  return (
    <PageFrame title={organizer.menu}>
      <Message>
        <p>{organizer.unavailable}</p>
      </Message>
    </PageFrame>
  );
}
