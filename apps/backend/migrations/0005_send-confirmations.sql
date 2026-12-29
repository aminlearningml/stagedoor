CREATE TABLE "GuestAccessToken" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"userId" uuid NOT NULL,
	"orderId" uuid NOT NULL,
	"tokenHash" text NOT NULL,
	"expires" timestamp (3) with time zone NOT NULL,
	"dateRevoked" timestamp (3) with time zone,
	CONSTRAINT "GuestAccessToken_tokenHash" UNIQUE("tokenHash")
);
--> statement-breakpoint
CREATE TABLE "MessageHistory" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"messageId" uuid NOT NULL,
	"sendNumber" integer NOT NULL,
	"kind" text NOT NULL,
	"providerEventId" text,
	CONSTRAINT "MessageHistory_providerEventId" UNIQUE("providerEventId"),
	CONSTRAINT "MessageHistory_kind" CHECK ("MessageHistory"."kind" in ('attempted', 'accepted', 'delivered', 'bounced', 'failed')),
	CONSTRAINT "MessageHistory_providerEventId_kind" CHECK (("MessageHistory"."kind" in ('delivered', 'bounced')) = ("MessageHistory"."providerEventId" is not null))
);
--> statement-breakpoint
ALTER TABLE "Message" DROP CONSTRAINT "Message_messageStatus";--> statement-breakpoint
ALTER TABLE "Message" ADD COLUMN "sendNumber" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "Message" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "Message" ADD COLUMN "nextAttemptDate" timestamp (3) with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "Message" ADD COLUMN "dateSent" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "GuestAccessToken" ADD CONSTRAINT "GuestAccessToken_userId_User_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MessageHistory" ADD CONSTRAINT "MessageHistory_messageId_Message_id_fk" FOREIGN KEY ("messageId") REFERENCES "public"."Message"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "GuestAccessToken_orderId" ON "GuestAccessToken" USING btree ("orderId");--> statement-breakpoint
CREATE INDEX "MessageHistory_messageId" ON "MessageHistory" USING btree ("messageId");--> statement-breakpoint
CREATE INDEX "Message_nextAttemptDate_due" ON "Message" USING btree ("nextAttemptDate") WHERE "Message"."nextAttemptDate" is not null;--> statement-breakpoint
ALTER TABLE "Message" ADD CONSTRAINT "Message_sendNumber" CHECK ("Message"."sendNumber" between 1 and 4);--> statement-breakpoint
ALTER TABLE "Message" ADD CONSTRAINT "Message_attempts" CHECK ("Message"."attempts" between 0 and 8);--> statement-breakpoint
ALTER TABLE "Message" ADD CONSTRAINT "Message_nextAttemptDate" CHECK (("Message"."messageStatus" in ('queued', 'sending')) = ("Message"."nextAttemptDate" is not null));--> statement-breakpoint
ALTER TABLE "Message" ADD CONSTRAINT "Message_dateSent" CHECK (("Message"."messageStatus" in ('sent', 'delivered', 'bounced')) = ("Message"."dateSent" is not null));--> statement-breakpoint
ALTER TABLE "Message" ADD CONSTRAINT "Message_messageStatus" CHECK ("Message"."messageStatus" in ('queued', 'sending', 'sent', 'delivered', 'bounced', 'failed'));