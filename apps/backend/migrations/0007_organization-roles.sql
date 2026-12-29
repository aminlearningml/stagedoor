CREATE TABLE "OrganizationRole" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"userId" uuid NOT NULL,
	"organizationId" uuid NOT NULL,
	"roleId" uuid NOT NULL,
	"kind" text NOT NULL,
	"dateEnded" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "OrganizationRole" ADD CONSTRAINT "OrganizationRole_userId_User_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "OrganizationRole" ADD CONSTRAINT "OrganizationRole_organization" FOREIGN KEY ("organizationId","kind") REFERENCES "public"."Organization"("id","kind") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "OrganizationRole" ADD CONSTRAINT "OrganizationRole_role" FOREIGN KEY ("roleId","kind") REFERENCES "public"."Role"("id","kind") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "OrganizationRole_current" ON "OrganizationRole" USING btree ("userId","organizationId","roleId") WHERE "OrganizationRole"."dateEnded" is null;