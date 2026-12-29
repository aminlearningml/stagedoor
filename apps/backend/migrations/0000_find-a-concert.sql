CREATE TABLE "MusicEvent" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organizerId" uuid NOT NULL,
	"placeId" uuid NOT NULL,
	"name" text NOT NULL,
	"doorTime" timestamp (3) with time zone,
	"startDate" timestamp (3) with time zone NOT NULL,
	"endDate" timestamp (3) with time zone,
	"datePublished" timestamp (3) with time zone,
	"eventStatus" text NOT NULL,
	CONSTRAINT "MusicEvent_endDate" CHECK ("MusicEvent"."endDate" >= "MusicEvent"."startDate"),
	CONSTRAINT "MusicEvent_eventStatus" CHECK ("MusicEvent"."eventStatus" in ('scheduled', 'postponed', 'rescheduled', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "MusicEventPerformer" (
	"musicEventId" uuid NOT NULL,
	"musicGroupId" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "MusicEventPerformer_musicEventId_musicGroupId_pk" PRIMARY KEY("musicEventId","musicGroupId"),
	CONSTRAINT "MusicEventPerformer_position" UNIQUE("musicEventId","position")
);
--> statement-breakpoint
CREATE TABLE "MusicGroup" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Offer" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"musicEventId" uuid NOT NULL,
	"name" text NOT NULL,
	"priceInCents" integer NOT NULL,
	"priceCurrency" text NOT NULL,
	"validFrom" timestamp (3) with time zone NOT NULL,
	"validThrough" timestamp (3) with time zone,
	"offerStatus" text NOT NULL,
	CONSTRAINT "Offer_priceInCents" CHECK ("Offer"."priceInCents" >= 0),
	CONSTRAINT "Offer_validThrough" CHECK ("Offer"."validThrough" >= "Offer"."validFrom"),
	CONSTRAINT "Offer_offerStatus" CHECK ("Offer"."offerStatus" in ('active', 'paused', 'withdrawn'))
);
--> statement-breakpoint
CREATE TABLE "Place" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"streetAddress" text NOT NULL,
	"addressLocality" text NOT NULL,
	"addressCountry" text NOT NULL,
	"timeZone" text NOT NULL,
	"maximumAttendeeCapacity" integer NOT NULL,
	CONSTRAINT "Place_capacity" CHECK ("Place"."maximumAttendeeCapacity" > 0)
);
--> statement-breakpoint
CREATE TABLE "Organization" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Stock" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"offerId" uuid NOT NULL,
	"musicEventId" uuid NOT NULL,
	"stockPoolId" uuid NOT NULL,
	"capacity" integer NOT NULL,
	"available" integer NOT NULL,
	CONSTRAINT "Stock_offerId" UNIQUE("offerId"),
	CONSTRAINT "Stock_available" CHECK ("Stock"."available" between 0 and "Stock"."capacity")
);
--> statement-breakpoint
CREATE TABLE "StockPool" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"musicEventId" uuid NOT NULL,
	"name" text NOT NULL,
	"capacity" integer NOT NULL,
	"available" integer NOT NULL,
	CONSTRAINT "StockPool_available" CHECK ("StockPool"."available" between 0 and "StockPool"."capacity")
);
--> statement-breakpoint
ALTER TABLE "MusicEvent" ADD CONSTRAINT "MusicEvent_placeId_Place_id_fk" FOREIGN KEY ("placeId") REFERENCES "public"."Place"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MusicEventPerformer" ADD CONSTRAINT "MusicEventPerformer_musicEventId_MusicEvent_id_fk" FOREIGN KEY ("musicEventId") REFERENCES "public"."MusicEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MusicEventPerformer" ADD CONSTRAINT "MusicEventPerformer_musicGroupId_MusicGroup_id_fk" FOREIGN KEY ("musicGroupId") REFERENCES "public"."MusicGroup"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_musicEventId_MusicEvent_id_fk" FOREIGN KEY ("musicEventId") REFERENCES "public"."MusicEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Stock" ADD CONSTRAINT "Stock_stockPoolId_StockPool_id_fk" FOREIGN KEY ("stockPoolId") REFERENCES "public"."StockPool"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "MusicEvent_startDate_id" ON "MusicEvent" USING btree ("startDate","id");--> statement-breakpoint
CREATE INDEX "Offer_musicEventId" ON "Offer" USING btree ("musicEventId");--> statement-breakpoint
CREATE INDEX "Stock_musicEventId" ON "Stock" USING btree ("musicEventId");--> statement-breakpoint
CREATE INDEX "StockPool_musicEventId" ON "StockPool" USING btree ("musicEventId");