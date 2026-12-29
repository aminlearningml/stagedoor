CREATE TABLE "TeamInvitation" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"organizationId" uuid NOT NULL,
	"roleId" uuid NOT NULL,
	"label" text NOT NULL,
	"tokenHash" text NOT NULL,
	"invitedByUserId" uuid NOT NULL,
	"acceptedByUserId" uuid,
	"invitationStatus" text DEFAULT 'open' NOT NULL,
	"expires" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "TeamInvitation_tokenHash" UNIQUE("tokenHash"),
	CONSTRAINT "TeamInvitation_invitationStatus" CHECK ("TeamInvitation"."invitationStatus" in ('open', 'accepted', 'withdrawn')),
	CONSTRAINT "TeamInvitation_acceptedByUserId" CHECK (("TeamInvitation"."invitationStatus" = 'accepted') = ("TeamInvitation"."acceptedByUserId" is not null))
);
--> statement-breakpoint
CREATE TABLE "SharedTicketLimit" (
	"musicEventId" uuid PRIMARY KEY NOT NULL,
	"ticketLimit" integer NOT NULL,
	CONSTRAINT "SharedTicketLimit_ticketLimit" CHECK ("SharedTicketLimit"."ticketLimit" between 0 and 10)
);
--> statement-breakpoint
CREATE TABLE "TicketInvitation" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"sharedBy" text NOT NULL,
	"kind" text NOT NULL,
	"musicEventId" uuid NOT NULL,
	"offerId" uuid NOT NULL,
	"ticketId" uuid,
	"label" text NOT NULL,
	"ticketCount" integer NOT NULL,
	"tokenHash" text NOT NULL,
	"createdByUserId" uuid NOT NULL,
	"invitationStatus" text DEFAULT 'open' NOT NULL,
	"expires" timestamp (3) with time zone NOT NULL,
	"orderId" uuid,
	CONSTRAINT "TicketInvitation_tokenHash" UNIQUE("tokenHash"),
	CONSTRAINT "TicketInvitation_sharedBy" CHECK ("TicketInvitation"."sharedBy" in ('organizer', 'customer')),
	CONSTRAINT "TicketInvitation_kind" CHECK ("TicketInvitation"."kind" in ('paid', 'gift')),
	CONSTRAINT "TicketInvitation_invitationStatus" CHECK ("TicketInvitation"."invitationStatus" in ('open', 'accepted', 'withdrawn', 'expired')),
	CONSTRAINT "TicketInvitation_orderId" CHECK (("TicketInvitation"."invitationStatus" = 'accepted') = ("TicketInvitation"."orderId" is not null)),
	CONSTRAINT "TicketInvitation_ticketId" CHECK (("TicketInvitation"."sharedBy" = 'customer') = ("TicketInvitation"."ticketId" is not null)),
	CONSTRAINT "TicketInvitation_ticketCount" CHECK ("TicketInvitation"."ticketCount" between 1 and 4)
);
--> statement-breakpoint
ALTER TABLE "AuditEntry" DROP CONSTRAINT "AuditEntry_subjectKind";--> statement-breakpoint
ALTER TABLE "Reservation" ALTER COLUMN "orderId" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ReservationItem" ALTER COLUMN "orderItemId" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "Reservation" ADD COLUMN "ticketInvitationId" uuid;--> statement-breakpoint
ALTER TABLE "TeamInvitation" ADD CONSTRAINT "TeamInvitation_organizationId_Organization_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "TeamInvitation" ADD CONSTRAINT "TeamInvitation_roleId_Role_id_fk" FOREIGN KEY ("roleId") REFERENCES "public"."Role"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "TeamInvitation" ADD CONSTRAINT "TeamInvitation_invitedByUserId_User_id_fk" FOREIGN KEY ("invitedByUserId") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "TeamInvitation" ADD CONSTRAINT "TeamInvitation_acceptedByUserId_User_id_fk" FOREIGN KEY ("acceptedByUserId") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "TicketInvitation" ADD CONSTRAINT "TicketInvitation_orderId_Order_id_fk" FOREIGN KEY ("orderId") REFERENCES "public"."Order"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "TeamInvitation_organizationId" ON "TeamInvitation" USING btree ("organizationId");--> statement-breakpoint
CREATE INDEX "TicketInvitation_musicEventId" ON "TicketInvitation" USING btree ("musicEventId");--> statement-breakpoint
CREATE UNIQUE INDEX "TicketInvitation_openTicket" ON "TicketInvitation" USING btree ("ticketId") WHERE "TicketInvitation"."invitationStatus" = 'open';--> statement-breakpoint
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_ticketInvitationId" UNIQUE("ticketInvitationId");--> statement-breakpoint
ALTER TABLE "AuditEntry" ADD CONSTRAINT "AuditEntry_subjectKind" CHECK ("AuditEntry"."subjectKind" in ('MusicEvent', 'Offer', 'User', 'Organization', 'RefundRequest', 'PlatformSettings', 'FeePromotion', 'PayoutAccount', 'DiscountCode', 'TicketInvitation', 'OrganizationRole'));--> statement-breakpoint
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_owner" CHECK ("Reservation"."orderId" is not null or "Reservation"."ticketInvitationId" is not null);--> statement-breakpoint
-- The program can't work without these, so they are no demo data (RFC-007, section 6).
UPDATE "Role" SET "name" = 'eventManager' WHERE "name" = 'staff';--> statement-breakpoint
INSERT INTO "Permission" ("name") VALUES ('TicketInvitation.edit'), ('OrganizationRole.edit');--> statement-breakpoint
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "Role" r CROSS JOIN "Permission" p
WHERE (r."name" = 'owner' AND p."name" IN ('TicketInvitation.edit', 'OrganizationRole.edit'))
  OR (r."name" = 'eventManager' AND p."name" IN ('MusicEvent.publish', 'TicketInvitation.edit'));
