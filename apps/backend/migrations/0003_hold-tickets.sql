CREATE TABLE "Reservation" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"orderId" uuid NOT NULL,
	"reservationStatus" text DEFAULT 'hold' NOT NULL,
	"expires" timestamp (3) with time zone NOT NULL,
	"dateEnded" timestamp (3) with time zone,
	CONSTRAINT "Reservation_orderId" UNIQUE("orderId"),
	CONSTRAINT "Reservation_reservationStatus" CHECK ("Reservation"."reservationStatus" in ('hold', 'confirmed', 'released')),
	CONSTRAINT "Reservation_dateEnded" CHECK (("Reservation"."reservationStatus" = 'hold') = ("Reservation"."dateEnded" is null))
);
--> statement-breakpoint
CREATE TABLE "ReservationItem" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"reservationId" uuid NOT NULL,
	"stockId" uuid NOT NULL,
	"orderItemId" uuid NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "ReservationItem_orderItemId" UNIQUE("orderItemId"),
	CONSTRAINT "ReservationItem_quantity" CHECK ("ReservationItem"."quantity" between 1 and 10)
);
--> statement-breakpoint
CREATE TABLE "Order" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"customerId" uuid NOT NULL,
	"organizerId" uuid NOT NULL,
	"musicEventId" uuid NOT NULL,
	"idempotencyKey" text NOT NULL,
	"requestHash" text NOT NULL,
	"orderStatus" text DEFAULT 'paymentDue' NOT NULL,
	"ticketCount" integer NOT NULL,
	"totalInCents" integer NOT NULL,
	"priceCurrency" text NOT NULL,
	"dateClosed" timestamp (3) with time zone,
	CONSTRAINT "Order_customerId_idempotencyKey" UNIQUE("customerId","idempotencyKey"),
	CONSTRAINT "Order_orderStatus" CHECK ("Order"."orderStatus" in ('paymentDue', 'paid', 'expired', 'cancelled')),
	CONSTRAINT "Order_ticketCount" CHECK ("Order"."ticketCount" between 1 and 10),
	CONSTRAINT "Order_totalInCents" CHECK ("Order"."totalInCents" >= 0),
	CONSTRAINT "Order_dateClosed" CHECK (("Order"."orderStatus" in ('expired', 'cancelled')) = ("Order"."dateClosed" is not null))
);
--> statement-breakpoint
CREATE TABLE "OrderItem" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"orderId" uuid NOT NULL,
	"offerId" uuid NOT NULL,
	"name" text NOT NULL,
	"orderQuantity" integer NOT NULL,
	"priceInCents" integer NOT NULL,
	CONSTRAINT "OrderItem_orderQuantity" CHECK ("OrderItem"."orderQuantity" between 1 and 10),
	CONSTRAINT "OrderItem_priceInCents" CHECK ("OrderItem"."priceInCents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ReservationItem" ADD CONSTRAINT "ReservationItem_reservationId_Reservation_id_fk" FOREIGN KEY ("reservationId") REFERENCES "public"."Reservation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ReservationItem" ADD CONSTRAINT "ReservationItem_stockId_Stock_id_fk" FOREIGN KEY ("stockId") REFERENCES "public"."Stock"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_Order_id_fk" FOREIGN KEY ("orderId") REFERENCES "public"."Order"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "Reservation_expires" ON "Reservation" USING btree ("expires") WHERE "Reservation"."reservationStatus" = 'hold';--> statement-breakpoint
CREATE INDEX "ReservationItem_reservationId" ON "ReservationItem" USING btree ("reservationId");--> statement-breakpoint
CREATE UNIQUE INDEX "Order_unpaid" ON "Order" USING btree ("customerId","musicEventId") WHERE "Order"."orderStatus" = 'paymentDue';--> statement-breakpoint
CREATE INDEX "OrderItem_orderId" ON "OrderItem" USING btree ("orderId");