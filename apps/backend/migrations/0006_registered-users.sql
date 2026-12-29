CREATE TABLE "Credential" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"userId" uuid NOT NULL,
	"kind" text NOT NULL,
	"secretHash" text NOT NULL,
	"dateEnded" timestamp (3) with time zone,
	CONSTRAINT "Credential_kind" CHECK ("Credential"."kind" in ('password'))
);
--> statement-breakpoint
CREATE TABLE "Permission" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "Permission_name" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "Role" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	CONSTRAINT "Role_name" UNIQUE("name"),
	CONSTRAINT "Role_id_kind" UNIQUE("id","kind"),
	CONSTRAINT "Role_kind" CHECK ("Role"."kind" in ('organizer', 'platform'))
);
--> statement-breakpoint
CREATE TABLE "RolePermission" (
	"roleId" uuid NOT NULL,
	"permissionId" uuid NOT NULL,
	CONSTRAINT "RolePermission_roleId_permissionId_pk" PRIMARY KEY("roleId","permissionId")
);
--> statement-breakpoint
ALTER TABLE "User" DROP CONSTRAINT "User_kind";--> statement-breakpoint
ALTER TABLE "MusicEvent" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "MusicEvent" ADD COLUMN "createdByUserId" uuid;--> statement-breakpoint
ALTER TABLE "MusicEvent" ADD COLUMN "expires" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "Organization" ADD COLUMN "kind" text DEFAULT 'organizer' NOT NULL;--> statement-breakpoint
ALTER TABLE "Session" ADD COLUMN "dateRevoked" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "Credential" ADD CONSTRAINT "Credential_userId_User_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_roleId_Role_id_fk" FOREIGN KEY ("roleId") REFERENCES "public"."Role"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_permissionId_Permission_id_fk" FOREIGN KEY ("permissionId") REFERENCES "public"."Permission"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "Credential_userId_kind" ON "Credential" USING btree ("userId","kind") WHERE "Credential"."dateEnded" is null;--> statement-breakpoint
CREATE INDEX "MusicEvent_organizerId" ON "MusicEvent" USING btree ("organizerId");--> statement-breakpoint
CREATE UNIQUE INDEX "User_registered_email" ON "User" USING btree (lower("email")) WHERE "User"."kind" = 'registered';--> statement-breakpoint
CREATE INDEX "ReservationItem_stockId" ON "ReservationItem" USING btree ("stockId");--> statement-breakpoint
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_id_kind" UNIQUE("id","kind");--> statement-breakpoint
ALTER TABLE "MusicEvent" ADD CONSTRAINT "MusicEvent_version" CHECK ("MusicEvent"."version" >= 1);--> statement-breakpoint
ALTER TABLE "MusicEvent" ADD CONSTRAINT "MusicEvent_expires" CHECK ("MusicEvent"."expires" is null or "MusicEvent"."createdByUserId" is not null);--> statement-breakpoint
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_kind" CHECK ("Organization"."kind" in ('organizer', 'platform'));--> statement-breakpoint
ALTER TABLE "User" ADD CONSTRAINT "User_registered" CHECK ("User"."kind" <> 'registered' or ("User"."name" is not null and "User"."email" is not null));--> statement-breakpoint
ALTER TABLE "User" ADD CONSTRAINT "User_kind" CHECK ("User"."kind" in ('guest', 'registered'));