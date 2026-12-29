ALTER TABLE "Ticket" DROP CONSTRAINT "Ticket_ticketStatus";--> statement-breakpoint
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_template";--> statement-breakpoint
ALTER TABLE "Refund" DROP CONSTRAINT "Refund_reason";--> statement-breakpoint
ALTER TABLE "Reservation" ADD COLUMN "isTransfer" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "TicketInvitation_orderId" ON "TicketInvitation" USING btree ("orderId");--> statement-breakpoint
CREATE INDEX "TicketInvitation_ticketId" ON "TicketInvitation" USING btree ("ticketId");--> statement-breakpoint
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_ticketStatus" CHECK ("Ticket"."ticketStatus" in ('valid', 'cancelled', 'shared'));--> statement-breakpoint
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_template" CHECK ("Notification"."template" in ('orderPaid', 'passwordReset', 'musicEventCancelled', 'musicEventPostponed', 'musicEventMoved', 'refundDecided', 'ticketShared', 'giftRefunded'));--> statement-breakpoint
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_reason" CHECK ("Refund"."reason" in ('latePayment', 'eventCancelled', 'eventMoved', 'requested', 'ticketShared'));