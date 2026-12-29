CREATE TABLE "AuditEntry" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"actorKind" text NOT NULL,
	"actorUserId" uuid NOT NULL,
	"organizationId" uuid NOT NULL,
	"action" text NOT NULL,
	"subjectKind" text NOT NULL,
	"subjectId" uuid NOT NULL,
	CONSTRAINT "AuditEntry_actorKind" CHECK ("AuditEntry"."actorKind" in ('user')),
	CONSTRAINT "AuditEntry_subjectKind" CHECK ("AuditEntry"."subjectKind" in ('MusicEvent', 'Offer'))
);
--> statement-breakpoint
ALTER TABLE "AuditEntry" ADD CONSTRAINT "AuditEntry_actorUserId_User_id_fk" FOREIGN KEY ("actorUserId") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "AuditEntry" ADD CONSTRAINT "AuditEntry_organizationId_Organization_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE no action ON UPDATE no action;