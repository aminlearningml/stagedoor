"use client";
import { LinkRow } from "../../../components/link-row.tsx";
import { useWords } from "../../../components/visitor.tsx";
import { ChangeButton } from "../../dashboard/change-button.tsx";
import { ReasonButton } from "../reason-button.tsx";

/** Stagedoor's yes, or no with a reason. */
export function Answer({
  refundRequestId,
  name,
}: {
  refundRequestId: string;
  /** What the request is for, for a screen reader. */
  name: string;
}) {
  const t = useWords().admin.refunds;
  return (
    <LinkRow>
      <ChangeButton
        area="admin"
        change="review"
        body={{ refundRequestId, isApproved: true }}
        label={t.acceptOf(name)}
      >
        {t.accept}
      </ChangeButton>
      <ReasonButton
        change="review"
        body={{ refundRequestId, isApproved: false }}
        label={t.declineOf(name)}
        question={t.whyNo}
        send={t.send}
      >
        {t.decline}
      </ReasonButton>
    </LinkRow>
  );
}
