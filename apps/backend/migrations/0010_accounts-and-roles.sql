CREATE TABLE "OneTimeToken" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"userId" uuid NOT NULL,
	"purpose" text NOT NULL,
	"tokenHash" text,
	"expires" timestamp (3) with time zone,
	"dateUsed" timestamp (3) with time zone,
	CONSTRAINT "OneTimeToken_tokenHash" UNIQUE("tokenHash"),
	CONSTRAINT "OneTimeToken_purpose" CHECK ("OneTimeToken"."purpose" in ('resetPassword'))
);
--> statement-breakpoint
ALTER TABLE "AuditEntry" DROP CONSTRAINT "AuditEntry_subjectKind";--> statement-breakpoint
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_template";--> statement-breakpoint
ALTER TABLE "AuditEntry" ALTER COLUMN "organizationId" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "MusicEvent" ADD COLUMN "isListed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "AuditEntry" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "Credential" ADD COLUMN "failedAttempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "Credential" ADD COLUMN "dateLastFailed" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "Credential" ADD COLUMN "blockedUntil" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "Organization" ADD COLUMN "dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "Organization" ADD COLUMN "isListed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "Organization" ADD COLUMN "organizationStatus" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "isShared" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "userStatus" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "accountUserId" uuid;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "inboxUserId" uuid;--> statement-breakpoint
ALTER TABLE "Order" ADD COLUMN "accountId" uuid;--> statement-breakpoint
ALTER TABLE "OneTimeToken" ADD CONSTRAINT "OneTimeToken_userId_User_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "OneTimeToken_userId" ON "OneTimeToken" USING btree ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "Organization_platform" ON "Organization" USING btree ("kind") WHERE "Organization"."kind" = 'platform';--> statement-breakpoint
CREATE INDEX "Organization_suspended" ON "Organization" USING btree ("id") WHERE "Organization"."organizationStatus" = 'suspended';--> statement-breakpoint
CREATE INDEX "Order_accountId" ON "Order" USING btree ("accountId");--> statement-breakpoint
ALTER TABLE "AuditEntry" ADD CONSTRAINT "AuditEntry_subjectKind" CHECK ("AuditEntry"."subjectKind" in ('MusicEvent', 'Offer', 'User', 'Organization'));--> statement-breakpoint
ALTER TABLE "Credential" ADD CONSTRAINT "Credential_failedAttempts" CHECK ("Credential"."failedAttempts" >= 0);--> statement-breakpoint
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_organizationStatus" CHECK ("Organization"."organizationStatus" in ('active', 'suspended'));--> statement-breakpoint
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_isListed" CHECK ("Organization"."kind" = 'organizer' or not "Organization"."isListed");--> statement-breakpoint
ALTER TABLE "User" ADD CONSTRAINT "User_userStatus" CHECK ("User"."userStatus" in ('active', 'disabled'));--> statement-breakpoint
ALTER TABLE "User" ADD CONSTRAINT "User_accountUserId" CHECK ("User"."accountUserId" is null or "User"."kind" = 'guest');--> statement-breakpoint
ALTER TABLE "User" ADD CONSTRAINT "User_inboxUserId" CHECK ("User"."inboxUserId" is null or ("User"."kind" = 'registered' and not "User"."isShared"));--> statement-breakpoint
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_template" CHECK ("Notification"."template" in ('orderPaid', 'passwordReset'));--> statement-breakpoint
-- What exists is our own demo: its accounts are shared, its organisers and concerts are listed.
UPDATE "User" SET "isShared" = true WHERE "kind" = 'registered';--> statement-breakpoint
UPDATE "Organization" SET "isListed" = true WHERE "kind" = 'organizer';--> statement-breakpoint
UPDATE "MusicEvent" SET "isListed" = true;--> statement-breakpoint
-- The program can't work without these, so they are no demo data (RFC-005, section 8).
INSERT INTO "Permission" ("name") VALUES ('User.view'), ('Order.view'), ('Organization.view'), ('User.block'), ('Organization.block');--> statement-breakpoint
INSERT INTO "Role" ("name", "kind") VALUES ('support', 'platform'), ('admin', 'platform');--> statement-breakpoint
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "Role" r CROSS JOIN "Permission" p
WHERE r."kind" = 'platform' AND (
  p."name" IN ('MusicEvent.view', 'User.view', 'Order.view', 'Organization.view')
  OR (r."name" = 'admin' AND p."name" IN ('MusicEvent.viewIncome', 'User.block', 'Organization.block'))
);
