CREATE TABLE "Ticket" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"reservationItemId" uuid NOT NULL,
	"position" integer NOT NULL,
	"ticketStatus" text DEFAULT 'valid' NOT NULL,
	CONSTRAINT "Ticket_reservationItemId_position" UNIQUE("reservationItemId","position"),
	CONSTRAINT "Ticket_position" CHECK ("Ticket"."position" between 1 and 10),
	CONSTRAINT "Ticket_ticketStatus" CHECK ("Ticket"."ticketStatus" in ('valid', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "Message" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"notificationId" uuid NOT NULL,
	"channel" text NOT NULL,
	"toRecipient" text NOT NULL,
	"messageStatus" text DEFAULT 'queued' NOT NULL,
	CONSTRAINT "Message_notificationId_channel" UNIQUE("notificationId","channel"),
	CONSTRAINT "Message_channel" CHECK ("Message"."channel" in ('email')),
	CONSTRAINT "Message_messageStatus" CHECK ("Message"."messageStatus" in ('queued'))
);
--> statement-breakpoint
CREATE TABLE "Notification" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"recipientUserId" uuid NOT NULL,
	"template" text NOT NULL,
	"subjectId" uuid NOT NULL,
	CONSTRAINT "Notification_recipient_template_subject" UNIQUE("recipientUserId","template","subjectId"),
	CONSTRAINT "Notification_template" CHECK ("Notification"."template" in ('orderPaid'))
);
--> statement-breakpoint
CREATE TABLE "Payment" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"orderId" uuid NOT NULL,
	"amountInCents" integer NOT NULL,
	"paymentStatus" text DEFAULT 'open' NOT NULL,
	"dateEnded" timestamp (3) with time zone,
	CONSTRAINT "Payment_id_amountInCents" UNIQUE("id","amountInCents"),
	CONSTRAINT "Payment_paymentStatus" CHECK ("Payment"."paymentStatus" in ('open', 'complete', 'declined', 'cancelled')),
	CONSTRAINT "Payment_amountInCents" CHECK ("Payment"."amountInCents" > 0),
	CONSTRAINT "Payment_dateEnded" CHECK (("Payment"."paymentStatus" = 'open') = ("Payment"."dateEnded" is null))
);
--> statement-breakpoint
CREATE TABLE "Refund" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"paymentId" uuid NOT NULL,
	"amountInCents" integer NOT NULL,
	"refundStatus" text DEFAULT 'open' NOT NULL,
	"attemptNumber" integer DEFAULT 1 NOT NULL,
	"dateCompleted" timestamp (3) with time zone,
	CONSTRAINT "Refund_paymentId" UNIQUE("paymentId"),
	CONSTRAINT "Refund_refundStatus" CHECK ("Refund"."refundStatus" in ('open', 'complete', 'failed')),
	CONSTRAINT "Refund_dateCompleted" CHECK (("Refund"."refundStatus" = 'complete') = ("Refund"."dateCompleted" is not null))
);
--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_reservationItemId_ReservationItem_id_fk" FOREIGN KEY ("reservationItemId") REFERENCES "public"."ReservationItem"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Message" ADD CONSTRAINT "Message_notificationId_Notification_id_fk" FOREIGN KEY ("notificationId") REFERENCES "public"."Notification"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_Order_id_fk" FOREIGN KEY ("orderId") REFERENCES "public"."Order"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_payment" FOREIGN KEY ("paymentId","amountInCents") REFERENCES "public"."Payment"("id","amountInCents") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "Payment_orderId" ON "Payment" USING btree ("orderId");--> statement-breakpoint
CREATE UNIQUE INDEX "Payment_openOrComplete" ON "Payment" USING btree ("orderId") WHERE "Payment"."paymentStatus" in ('open', 'complete');--> statement-breakpoint
CREATE INDEX "Payment_open" ON "Payment" USING btree ("dateCreated") WHERE "Payment"."paymentStatus" = 'open';--> statement-breakpoint
CREATE INDEX "Refund_unfinished" ON "Refund" USING btree ("id") WHERE "Refund"."refundStatus" <> 'complete';