-- The program can't work without these, so they are no demo data (RFC-004, section 8).
INSERT INTO "Permission" ("name") VALUES ('MusicEvent.view'), ('MusicEvent.edit'), ('MusicEvent.publish'), ('MusicEvent.viewIncome'), ('Offer.pause');--> statement-breakpoint
INSERT INTO "Role" ("name", "kind") VALUES ('owner', 'organizer'), ('staff', 'organizer');--> statement-breakpoint
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "Role" r CROSS JOIN "Permission" p
WHERE r."name" = 'owner' OR p."name" IN ('MusicEvent.view', 'MusicEvent.edit', 'Offer.pause');
