CREATE TABLE "Seat" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"seatMapAreaId" uuid NOT NULL,
	"rowName" text NOT NULL,
	"seatNumber" integer NOT NULL,
	"x" integer NOT NULL,
	"y" integer NOT NULL,
	"isAccessible" boolean DEFAULT false NOT NULL,
	CONSTRAINT "Seat_row_number" UNIQUE("seatMapAreaId","rowName","seatNumber")
);
--> statement-breakpoint
CREATE TABLE "SeatMap" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"placeId" uuid NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "SeatMapArea" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"seatMapId" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"capacity" integer NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "SeatMapArea_position" UNIQUE("seatMapId","position"),
	CONSTRAINT "SeatMapArea_name" UNIQUE("seatMapId","name"),
	CONSTRAINT "SeatMapArea_kind" CHECK ("SeatMapArea"."kind" in ('standing', 'seated')),
	CONSTRAINT "SeatMapArea_capacity" CHECK ("SeatMapArea"."capacity" > 0)
);
--> statement-breakpoint
CREATE TABLE "SeatAllocation" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"musicEventId" uuid NOT NULL,
	"seatId" uuid NOT NULL,
	"reservationItemId" uuid NOT NULL,
	"position" integer NOT NULL,
	"dateReleased" timestamp (3) with time zone,
	CONSTRAINT "SeatAllocation_position" CHECK ("SeatAllocation"."position" between 1 and 10)
);
--> statement-breakpoint
ALTER TABLE "MusicEvent" ADD COLUMN "seatMapId" uuid;--> statement-breakpoint
ALTER TABLE "Offer" ADD COLUMN "seatMapAreaId" uuid;--> statement-breakpoint
ALTER TABLE "StockPool" ADD COLUMN "seatMapAreaId" uuid;--> statement-breakpoint
ALTER TABLE "Seat" ADD CONSTRAINT "Seat_seatMapAreaId_SeatMapArea_id_fk" FOREIGN KEY ("seatMapAreaId") REFERENCES "public"."SeatMapArea"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "SeatMap" ADD CONSTRAINT "SeatMap_placeId_Place_id_fk" FOREIGN KEY ("placeId") REFERENCES "public"."Place"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "SeatMapArea" ADD CONSTRAINT "SeatMapArea_seatMapId_SeatMap_id_fk" FOREIGN KEY ("seatMapId") REFERENCES "public"."SeatMap"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "SeatAllocation" ADD CONSTRAINT "SeatAllocation_reservationItemId_ReservationItem_id_fk" FOREIGN KEY ("reservationItemId") REFERENCES "public"."ReservationItem"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "SeatMap_placeId" ON "SeatMap" USING btree ("placeId");--> statement-breakpoint
CREATE UNIQUE INDEX "SeatAllocation_seat" ON "SeatAllocation" USING btree ("musicEventId","seatId") WHERE "SeatAllocation"."dateReleased" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "SeatAllocation_place" ON "SeatAllocation" USING btree ("reservationItemId","position") WHERE "SeatAllocation"."dateReleased" is null;--> statement-breakpoint
CREATE INDEX "SeatAllocation_reservationItemId" ON "SeatAllocation" USING btree ("reservationItemId");--> statement-breakpoint
ALTER TABLE "MusicEvent" ADD CONSTRAINT "MusicEvent_seatMapId_SeatMap_id_fk" FOREIGN KEY ("seatMapId") REFERENCES "public"."SeatMap"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_seatMapAreaId_SeatMapArea_id_fk" FOREIGN KEY ("seatMapAreaId") REFERENCES "public"."SeatMapArea"("id") ON DELETE no action ON UPDATE no action;