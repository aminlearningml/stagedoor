CREATE TABLE "MusicEventChange" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"musicEventId" uuid NOT NULL,
	"version" integer NOT NULL,
	"kind" text NOT NULL,
	"previousStartDate" timestamp (3) with time zone,
	"newStartDate" timestamp (3) with time zone,
	"previousPlaceId" uuid,
	"newPlaceId" uuid,
	"refundDeadlineDate" timestamp (3) with time zone,
	"dateHandled" timestamp (3) with time zone,
	CONSTRAINT "MusicEventChange_version" UNIQUE("musicEventId","version"),
	CONSTRAINT "MusicEventChange_kind" CHECK ("MusicEventChange"."kind" in ('cancelled', 'postponed', 'rescheduled', 'placeChanged'))
);
--> statement-breakpoint
CREATE TABLE "RefundItem" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"refundId" uuid NOT NULL,
	"ticketId" uuid NOT NULL,
	"priceInCents" integer NOT NULL,
	CONSTRAINT "RefundItem_ticketId" UNIQUE("ticketId"),
	CONSTRAINT "RefundItem_priceInCents" CHECK ("RefundItem"."priceInCents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "RefundRequest" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"orderId" uuid NOT NULL,
	"requestedByUserId" uuid NOT NULL,
	"reason" text NOT NULL,
	"requestStatus" text DEFAULT 'open' NOT NULL,
	"acceptedByUserId" uuid,
	"dateAccepted" timestamp (3) with time zone,
	"decidedByUserId" uuid,
	"dateDecided" timestamp (3) with time zone,
	"declineReason" text,
	CONSTRAINT "RefundRequest_reason" CHECK ("RefundRequest"."reason" in ('ill', 'cannotAttend', 'other')),
	CONSTRAINT "RefundRequest_requestStatus" CHECK ("RefundRequest"."requestStatus" in ('open', 'inReview', 'approved', 'declined', 'withdrawn')),
	CONSTRAINT "RefundRequest_dateAccepted" CHECK ("RefundRequest"."requestStatus" <> 'inReview' or "RefundRequest"."dateAccepted" is not null),
	CONSTRAINT "RefundRequest_dateDecided" CHECK (("RefundRequest"."requestStatus" in ('open', 'inReview')) = ("RefundRequest"."dateDecided" is null)),
	CONSTRAINT "RefundRequest_declineReason" CHECK (("RefundRequest"."requestStatus" = 'declined') = ("RefundRequest"."declineReason" is not null))
);
--> statement-breakpoint
CREATE TABLE "RefundRequestItem" (
	"refundRequestId" uuid NOT NULL,
	"ticketId" uuid NOT NULL,
	CONSTRAINT "RefundRequestItem_refundRequestId_ticketId_pk" PRIMARY KEY("refundRequestId","ticketId")
);
--> statement-breakpoint
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_recipient_template_subject";--> statement-breakpoint
ALTER TABLE "Refund" DROP CONSTRAINT "Refund_payment";--> statement-breakpoint
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_id_amountInCents";--> statement-breakpoint
ALTER TABLE "Refund" DROP CONSTRAINT "Refund_paymentId";--> statement-breakpoint
ALTER TABLE "AuditEntry" DROP CONSTRAINT "AuditEntry_subjectKind";--> statement-breakpoint
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_template";--> statement-breakpoint
ALTER TABLE "Stock" ADD COLUMN "stockStatus" text DEFAULT 'open' NOT NULL;--> statement-breakpoint
ALTER TABLE "Ticket" ADD COLUMN "dateCancelled" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "Notification" ADD COLUMN "causeId" uuid;--> statement-breakpoint
ALTER TABLE "Order" ADD COLUMN "musicEventVersion" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "Order" ADD COLUMN "toldMusicEventVersion" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "Payment" ADD COLUMN "refundedInCents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Until now every refund was for a payment that came too late.
ALTER TABLE "Refund" ADD COLUMN "reason" text DEFAULT 'latePayment' NOT NULL;--> statement-breakpoint
ALTER TABLE "Refund" ALTER COLUMN "reason" DROP DEFAULT;--> statement-breakpoint
UPDATE "Payment" p SET "refundedInCents" = r."amountInCents" FROM "Refund" r WHERE r."paymentId" = p."id";--> statement-breakpoint
UPDATE "Ticket" SET "dateCancelled" = now() WHERE "ticketStatus" = 'cancelled';--> statement-breakpoint
UPDATE "Order" o SET "musicEventVersion" = e."version", "toldMusicEventVersion" = e."version"
FROM "MusicEvent" e WHERE e."id" = o."musicEventId";--> statement-breakpoint
ALTER TABLE "MusicEventChange" ADD CONSTRAINT "MusicEventChange_musicEventId_MusicEvent_id_fk" FOREIGN KEY ("musicEventId") REFERENCES "public"."MusicEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MusicEventChange" ADD CONSTRAINT "MusicEventChange_previousPlaceId_Place_id_fk" FOREIGN KEY ("previousPlaceId") REFERENCES "public"."Place"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MusicEventChange" ADD CONSTRAINT "MusicEventChange_newPlaceId_Place_id_fk" FOREIGN KEY ("newPlaceId") REFERENCES "public"."Place"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "RefundItem" ADD CONSTRAINT "RefundItem_refundId_Refund_id_fk" FOREIGN KEY ("refundId") REFERENCES "public"."Refund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_orderId_Order_id_fk" FOREIGN KEY ("orderId") REFERENCES "public"."Order"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "RefundRequestItem" ADD CONSTRAINT "RefundRequestItem_refundRequestId_RefundRequest_id_fk" FOREIGN KEY ("refundRequestId") REFERENCES "public"."RefundRequest"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "MusicEventChange_unhandled" ON "MusicEventChange" USING btree ("id") WHERE "MusicEventChange"."dateHandled" is null;--> statement-breakpoint
CREATE INDEX "RefundItem_refundId" ON "RefundItem" USING btree ("refundId");--> statement-breakpoint
CREATE INDEX "RefundRequest_orderId" ON "RefundRequest" USING btree ("orderId");--> statement-breakpoint
CREATE INDEX "RefundRequest_waiting" ON "RefundRequest" USING btree ("requestStatus","id") WHERE "RefundRequest"."requestStatus" in ('open', 'inReview');--> statement-breakpoint
CREATE UNIQUE INDEX "RefundRequest_onePerOrder" ON "RefundRequest" USING btree ("orderId") WHERE "RefundRequest"."requestStatus" in ('open', 'inReview');--> statement-breakpoint
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_paymentId_Payment_id_fk" FOREIGN KEY ("paymentId") REFERENCES "public"."Payment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "Order_musicEventId" ON "Order" USING btree ("musicEventId");--> statement-breakpoint
CREATE INDEX "Refund_paymentId" ON "Refund" USING btree ("paymentId");--> statement-breakpoint
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipient_template_subject_cause" UNIQUE NULLS NOT DISTINCT("recipientUserId","template","subjectId","causeId");--> statement-breakpoint
ALTER TABLE "AuditEntry" ADD CONSTRAINT "AuditEntry_subjectKind" CHECK ("AuditEntry"."subjectKind" in ('MusicEvent', 'Offer', 'User', 'Organization', 'RefundRequest'));--> statement-breakpoint
ALTER TABLE "Stock" ADD CONSTRAINT "Stock_stockStatus" CHECK ("Stock"."stockStatus" in ('open', 'stopped'));--> statement-breakpoint
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_dateCancelled" CHECK (("Ticket"."ticketStatus" = 'cancelled') = ("Ticket"."dateCancelled" is not null));--> statement-breakpoint
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_template" CHECK ("Notification"."template" in ('orderPaid', 'passwordReset', 'musicEventCancelled', 'musicEventPostponed', 'musicEventMoved', 'refundDecided'));--> statement-breakpoint
ALTER TABLE "Order" ADD CONSTRAINT "Order_toldMusicEventVersion" CHECK ("Order"."toldMusicEventVersion" >= "Order"."musicEventVersion");--> statement-breakpoint
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_refundedInCents" CHECK ("Payment"."refundedInCents" between 0 and "Payment"."amountInCents");--> statement-breakpoint
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_amountInCents" CHECK ("Refund"."amountInCents" > 0);--> statement-breakpoint
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_reason" CHECK ("Refund"."reason" in ('latePayment', 'eventCancelled', 'eventMoved', 'requested'));--> statement-breakpoint
-- Our examples that are no longer as planned. Nobody has to hear it, and the old date is unknown.
INSERT INTO "MusicEventChange" ("musicEventId", "version", "kind", "previousStartDate", "newStartDate", "dateHandled")
SELECT "id", "version", CASE "eventStatus" WHEN 'cancelled' THEN 'cancelled' WHEN 'postponed' THEN 'postponed' ELSE 'rescheduled' END,
  CASE "eventStatus" WHEN 'rescheduled' THEN "startDate" - interval '1 day' END,
  CASE "eventStatus" WHEN 'rescheduled' THEN "startDate" END, now()
FROM "MusicEvent" WHERE "eventStatus" <> 'scheduled' AND "createdByUserId" IS NULL;--> statement-breakpoint
INSERT INTO "Permission" ("name") VALUES ('MusicEvent.cancel'), ('MusicEvent.move'), ('RefundRequest.decide'), ('RefundRequest.review');--> statement-breakpoint
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "Role" r CROSS JOIN "Permission" p
WHERE (r."name" IN ('owner', 'admin') AND p."name" IN ('MusicEvent.cancel', 'MusicEvent.move', 'RefundRequest.decide'))
  OR (r."name" IN ('support', 'admin') AND p."name" = 'RefundRequest.review');
