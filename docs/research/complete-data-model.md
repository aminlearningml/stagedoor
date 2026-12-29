# The Complete Data Model: What We Thought Through

This page describes, and doesn't decide. [ADR-003](../adr/003-data-model.md) decides the tables of Phase 2. The [roadmap](../00-roadmap.md) decides what we build and when, and the RFC of each feature decides its exact fields.

**Why it exists:** later features should not force us to change what an existing row means. So we designed them on 28 December 2026, and checked that the tables of Phase 2 can grow into them.

| When | Tables |
| :--- | :--- |
| **Phase 2** | 28 |
| **Phase 3,** at the earliest | 36 |
| **MCP** | 5 |
| **Later** | 11 |
| **Total** | 80 |

The modules Files, Billing and Support come from [ADR-005](../adr/005-later-modules-and-waiting-room.md).

The table Promotion and the fields for fees and payment costs came after ADR-003 and the [trial](data-model-trial.md), which both count 79 tables. They don't change Phase 2.

## The Tables of Phase 2

```mermaid
erDiagram
    User ||--o{ Credential : userId
    User ||--o{ Session : userId
    User ||--o{ GuestAccessToken : userId
    Role ||--o{ RolePermission : roleId
    Permission ||--o{ RolePermission : permissionId
    User ||--o{ OrganizationRole : userId
    Organization ||--o{ OrganizationRole : organizationId
    Role ||--o{ OrganizationRole : roleId
    User |o--o{ AuditEntry : actorUserId
    Organization |o--o{ AuditEntry : organizationId
    Organization ||..o{ MusicEvent : organizerId
    Place ||--o{ MusicEvent : placeId
    MusicEvent ||--o{ MusicEventPerformer : musicEventId
    MusicGroup ||--o{ MusicEventPerformer : musicGroupId
    MusicEvent ||--o{ MusicEventChange : musicEventId
    Place |o--o{ MusicEventChange : previousPlaceId
    MusicEvent ||--o{ Offer : musicEventId
    MusicEvent ||..o{ StockPool : musicEventId
    Offer ||..o| Stock : offerId
    MusicEvent ||..o{ Stock : musicEventId
    StockPool ||--o{ Stock : stockPoolId
    Order ||..o| Reservation : orderId
    Reservation ||--o{ ReservationItem : reservationId
    Stock ||--o{ ReservationItem : stockId
    OrderItem ||..o| ReservationItem : orderItemId
    ReservationItem ||--o{ Ticket : reservationItemId
    User ||..o{ Order : customerId
    Organization |o..o{ Order : organizerId
    MusicEvent |o..o{ Order : musicEventId
    Order ||--o{ OrderItem : orderId
    Offer ||..o{ OrderItem : offerId
    Order ||--o{ Payment : orderId
    Payment ||--o{ Refund : paymentId
    User |o..o{ Refund : requestedByUserId
    User |o..o{ Notification : recipientUserId
    Notification ||--o{ Message : notificationId
    Message ||--o{ MessageHistory : messageId
```

A solid line is a foreign key. A dotted line crosses a module border, so only the ID is stored. The word on a line is the field.

## All Tables

**How to read the fields:**
- `userId` → User is a foreign key. `userId` ⇢ User is only the ID, because that table belongs to another module.
- A question mark means that the field may be empty.
- Words after a colon are the only values it can have.
- A phase in brackets means that the field is added in that phase.
- Every table also has an `id` and a `dateCreated`.

### Identity: who someone is, and what they may do

| Table | When | What it is | Fields |
| :--- | :--- | :--- | :--- |
| **User** | Phase 2 | An account. A guest is a user without a way to sign in | `kind`: guest / registered; `name`?; `email`?; `dateEmailVerified`?; `telephone`? (Phase 3); `dateTelephoneVerified`? (Phase 3); `language`? (Later); `userStatus`: active / disabled / merged / deleted; `mergedIntoUserId`? → User |
| **Credential** | Phase 2 | One way to sign in: a password first, others later | `userId` → User; `kind`: password / external / passkey / totp; `provider`? (Later); `identifier`? (Later); `secretHash`?; `dateEnded`? |
| **Session** | Phase 2 | One signed-in browser, also for a guest | `userId` → User; `tokenHash`, unique; `expires`; `dateRevoked`?; `dateSecondFactor`? (Phase 3) |
| **OneTimeToken** | Phase 3 | A link that works once, for exactly one address | `userId` → User; `purpose`: verifyEmail / changeEmail / resetPassword / verifyTelephone; `address`; `tokenHash`, unique; `expires`; `dateUsed`? |
| **GuestAccessToken** | Phase 2 | A guest's link to their orders. Works until it expires or is revoked | `userId` → User; `tokenHash`, unique; `expires`; `dateRevoked`? |
| **Organization** | Phase 2 | An organiser (pending until it is checked), or Stagedoor itself (the platform) | `kind`: organizer / platform; `name`; `organizationStatus`: pending / active / suspended / closed |
| **Role** | Phase 2 | A named set of permissions: owner, staff, support, admin | `name`; `kind`: organizer / platform; `isSecondFactorRequired` (Phase 3) |
| **Permission** | Phase 2 | One thing someone may do, such as MusicEvent.cancel | `name`, unique; `isGrantable` (MCP) |
| **RolePermission** | Phase 2 | Which permissions a role has | `roleId` → Role; `permissionId` → Permission |
| **OrganizationRole** | Phase 2 | Who works where, in which role. Ended, never deleted | `userId` → User; `organizationId` → Organization; `roleId` → Role; `kind`: organizer / platform; `grantedByUserId`? → User; `dateEnded`? |
| **OrganizationInvitation** | Phase 3 | Asks someone to join, before they have an account | `organizationId` → Organization; `roleId` → Role; `kind`: organizer / platform; `email`?; `tokenHash`, unique; `invitedByUserId` → User; `invitationStatus`: pending / accepted / declined / revoked / expired; `expires` |
| **OrganizationVerification** | Phase 3 | One attempt to prove who an organiser is (KYC, simulated) | `organizationId` → Organization; `legalName`; `streetAddress`; `addressCountry`; `registrationNumber`; `verificationStatus`: submitted / approved / rejected / withdrawn; `submittedByUserId` → User; `decidedByUserId`? → User; `reason`?; `dateDecided`? |
| **OrganizationVerificationDocument** | Phase 3 | A sample document that belongs to that attempt | `organizationVerificationId` → OrganizationVerification; `kind`; `fileId` ⇢ File |
| **OrganizationTerms** | Phase 3 | What we agreed with an organiser: our fees, and when we pay out | `organizationId` → Organization; `kind`: starter / standard; `ticketFeePercentage`; `ticketFeeInCents`; `priceCurrency`; `productFeePercentage`; `productFeeInCents`; `payoutDelayInDays`; `validFrom`; `acceptedByUserId`? → User; `dateAccepted`? |
| **PrivacyRequest** | Phase 3 | Export or erase my data, now or after the concert | `userId` → User; `kind`: export / erasure; `requestStatus`: received / waiting / running / complete / refused / cancelled; `waitDate`?; `dueDate`; `fileId`? ⇢ File |
| **ConsentEntry** | Phase 3 | Proof that someone allowed or stopped marketing | `userId` → User; `organizationId`? → Organization; `purpose`: terms / marketing; `textVersion`; `action`: given / withdrawn |
| **ApiClient** | Phase 3 | A program: an organiser's own system, or an AI app | `kind`: organizer / app; `organizationId`? → Organization; `name`; `clientStatus`: active / suspended / revoked |
| **ApiClientSecret** | Phase 3 | Its key. Two can work at once, to replace one safely | `apiClientId` → ApiClient; `secretHash`, unique; `expires`?; `dateRevoked`? |
| **ApiClientPermission** | Phase 3 | The most this program may ever do | `apiClientId` → ApiClient; `permissionId` → Permission |
| **ApiClientRedirect** | MCP | Where an AI app may send the user back to | `apiClientId` → ApiClient; `address` |
| **AccessGrant** | MCP | A user lets an AI app act for them | `userId` → User; `apiClientId` → ApiClient; `organizationId`? → Organization; `grantStatus`: active / revoked; `expires`? |
| **AccessGrantPermission** | MCP | What it may do, and what needs a yes each time | `accessGrantId` → AccessGrant; `permissionId` → Permission; `isApprovalRequired` |
| **AccessGrantToken** | MCP | The codes and tokens of that grant | `accessGrantId` → AccessGrant; `kind`: code / access / refresh; `tokenHash`, unique; `codeChallenge`?; `expires`; `dateUsed`?; `dateRevoked`? |
| **AccessGrantApproval** | MCP | A person's yes to one exact action, such as buying 2 tickets for at most 90 euros | `accessGrantId` → AccessGrant; `action`; `requestHash`; `summary`; `maximumAmountInCents`?; `approvalStatus`: pending / approved / declined / expired / used; `decidedBySessionId`? → Session; `expires` |
| **ScanDevice** | Phase 3 | A phone at the entrance or the merch stand, paired for one concert | `organizationId` → Organization; `musicEventId` ⇢ MusicEvent; `name`; `purpose`: entrance / pickup; `tokenHash`, unique; `pairedByUserId` → User; `expires`; `dateRevoked`? |
| **AuditEntry** | Phase 2 | Who did what, and why. Only added, never changed | `actorKind`: user / client / system; `actorUserId`? → User; `apiClientId`? → ApiClient (Phase 3); `accessGrantApprovalId`? → AccessGrantApproval (MCP); `process`?; `changes`?; `organizationId`? → Organization; `action`; `subjectKind`; `subjectId`; `reason`? |

### Catalog: what is on, where, and for what price

| Table | When | What it is | Fields |
| :--- | :--- | :--- | :--- |
| **Place** | Phase 2 | A venue | `name`; `streetAddress`; `addressLocality`; `addressCountry`; `timeZone`; `maximumAttendeeCapacity`; `mergedIntoPlaceId`? → Place (Phase 3) |
| **SeatMap** | Phase 3 | One version of a venue's plan. Frozen once published | `placeId` → Place; `version`; `seatMapStatus`: draft / published; `modelFileId`? ⇢ File (Later) |
| **SeatMapArea** | Phase 3 | A stand or a standing area on the plan | `seatMapId` → SeatMap; `name`; `kind`: standing / seated; `capacity`; `shape` |
| **Seat** | Phase 3 | One chair, with its position for the plan and the 3D view | `seatMapAreaId` → SeatMapArea; `rowName`; `seatNumber`; `x`; `y`; `z`? (Later); `isAccessible` |
| **MusicGroup** | Phase 2 | An artist or band | `name`; `mergedIntoMusicGroupId`? → MusicGroup (Phase 3) |
| **MusicEvent** | Phase 2 | A concert | `organizerId` ⇢ Organization; `placeId` → Place; `seatMapId`? → SeatMap (Phase 3); `name`; `description`?; `genre`?; `doorTime`?; `startDate`; `endDate`?; `datePublished`?; `eventStatus`: scheduled / postponed / rescheduled / cancelled; `dateBlocked`? (Phase 3); `isReentryAllowed` (Phase 3); `isHolderNameRequired` (Phase 3); `organizationTermsId`? ⇢ OrganizationTerms (Phase 3); `image`?; `imageFileId`? ⇢ File (Phase 3); `externalReference`? (Phase 3); `version` |
| **MusicEventPerformer** | Phase 2 | Who plays, and in which order | `musicEventId` → MusicEvent; `musicGroupId` → MusicGroup; `position` |
| **MusicEventChange** | Phase 2 | A change that ticket holders must hear about | `musicEventId` → MusicEvent; `kind`: cancelled / postponed / rescheduled / placeChanged; `previousStartDate`?; `newStartDate`?; `previousPlaceId`? → Place; `newPlaceId`? → Place; `refundDeadlineDate`? (Phase 3); `dateHandled`? |
| **Product** | Phase 3 | Merch or an extra, such as a T-shirt or parking | `organizerId` ⇢ Organization; `kind`: goods / service; `name`; `description`?; `imageFileId`? ⇢ File; `productStatus`: active / withdrawn |
| **ProductVariant** | Phase 3 | A size or colour of it | `productId` → Product; `name`; `sku`? |
| **Offer** | Phase 2 | Something for sale at a concert: a ticket type such as Standing, or later a product | `musicEventId` → MusicEvent; `kind`: ticket / product (Phase 3); `productVariantId`? → ProductVariant (Phase 3); `name`; `priceInCents`; `priceCurrency`; `validFrom`; `validThrough`?; `offerStatus`: active / paused / withdrawn; `feePayer`: customer / organizer (Phase 3); `isTicketRequired` (Phase 3); `attendanceMode`: venue / online (Later); `externalReference`? (Phase 3); `version` |
| **OfferAddOn** | Phase 3 | Upselling: what we suggest or include with a ticket type | `musicEventId` → MusicEvent; `offerId` → Offer; `kind`: suggested / included / upgrade; `productId`? → Product; `upgradeOfferId`? → Offer; `quantity`; `position` |
| **MusicEventStream** | Later | The live stream of a concert | `musicEventId` → MusicEvent, unique; `providerReference`; `streamStatus`: planned / live / ended; `replayEndDate`? |

### Inventory: how many places are left, and who has them

| Table | When | What it is | Fields |
| :--- | :--- | :--- | :--- |
| **StockPool** | Phase 2 | The places that one or more ticket types draw from, such as 5,000 standing | `musicEventId` ⇢ MusicEvent; `kind`: ticket / product (Phase 3); `name`; `seatMapAreaId`? ⇢ SeatMapArea (Phase 3); `capacity`; `available` |
| **Stock** | Phase 2 | The counter of one offer, with its own limit | `offerId` ⇢ Offer, unique; `musicEventId` ⇢ MusicEvent; `stockPoolId` → StockPool; `kind`: ticket / product (Phase 3); `capacity`; `available`; `stockStatus`: open / stopped / waitingListOnly |
| **MusicEventSeat** | Phase 3 | A chair that is for sale at one concert | `musicEventId` ⇢ MusicEvent; `seatId` ⇢ Seat; `stockPoolId` → StockPool; `seatStatus`: open / blocked / retired |
| **Reservation** | Phase 2 | The hold of an order. Confirmed after payment | `orderId` ⇢ Order, unique; `reservationStatus`: hold / confirmed / released; `expires`; `dateEnded`? |
| **ReservationItem** | Phase 2 | The part of the hold that belongs to one order item. Never changes | `reservationId` → Reservation; `stockId` → Stock; `orderItemId` ⇢ OrderItem, unique; `quantity` |
| **SeatAllocation** | Phase 3 | Which chair belongs to which place in the hold | `musicEventSeatId` → MusicEventSeat; `reservationItemId` → ReservationItem; `position`; `dateReleased`? |
| **Ticket** | Phase 2 | One admission, with its own code and status | `reservationItemId` → ReservationItem; `position`; `ticketToken`, unique; `ticketStatus`: valid / used / cancelled; `holderUserId`? ⇢ User (Later); `holderName`? (Phase 3); `dateUsed`? (Phase 3); `dateCancelled`? |
| **ProductUnit** | Phase 3 | One piece of merch that someone bought, and whether they have it | `reservationItemId` → ReservationItem; `position`; `unitStatus`: open / handedOver / sent / returned / cancelled; `dateHandedOver`?; `handedOverByUserId`? ⇢ User; `scanDeviceId`? ⇢ ScanDevice |
| **TicketTransfer** | Later | Gives a ticket to a companion through a link | `ticketId` → Ticket; `fromUserId` ⇢ User; `toUserId`? ⇢ User; `tokenHash`, unique; `transferStatus`: offered / accepted / withdrawn / expired; `expires` |
| **TicketScan** | Phase 3 | Every scan at the door, also a refused one | `musicEventId` ⇢ MusicEvent; `scanDeviceId` ⇢ ScanDevice; `ticketId`? → Ticket; `direction`: in / out; `result`: admitted / refused; `refusalReason`?; `dateScanned`; `isOffline` |
| **WaitingListEntry** | Phase 3 | A place in the line for a sold-out ticket type | `userId` ⇢ User; `stockId` → Stock; `quantity`; `entryStatus`: waiting / offered / ordered / expired / left / closed; `expires`?; `orderId`? ⇢ Order, unique |

### Orders: who buys, what they agreed to, and all their money

| Table | When | What it is | Fields |
| :--- | :--- | :--- | :--- |
| **Order** | Phase 2 | One purchase of one customer, for one concert | `orderNumber`, unique; `kind`: concert / giftVoucher (Later); `customerId` ⇢ User; `organizerId`? ⇢ Organization; `musicEventId`? ⇢ MusicEvent; `idempotencyKey`; `requestHash`; `orderStatus`: paymentDue / paid / expired / cancelled; `ticketCount`; `priceCurrency`; `subtotalInCents`; `discountCodeId`? → DiscountCode (Phase 3); `discountInCents` (Phase 3); `feeInCents` (Phase 3); `shippingInCents` (Later); `totalInCents`; `pickupToken`?, unique (Phase 3); `issuedByUserId`? ⇢ User (Phase 3); `trackingLinkId`? → TrackingLink (Phase 3); `datePaid`?; `dateClosed`? |
| **OrderItem** | Phase 2 | One ticket type or product in the order, with the name and price at that moment | `orderId` → Order; `offerId` ⇢ Offer; `kind`: ticket / product (Phase 3); `name`; `orderQuantity`; `priceInCents`; `discountInCents` (Phase 3); `customerFeeInCents` (Phase 3); `organizerFeeInCents` (Phase 3); `includedInOrderItemId`? → OrderItem (Phase 3); `shipmentId`? → Shipment (Later) |
| **TicketUpgrade** | Phase 3 | Swaps a sold ticket for a better one, bought in a new order | `fromTicketId` ⇢ Ticket; `orderItemId` → OrderItem; `position`; `upgradeStatus`: open / complete / cancelled |
| **Shipment** | Later | A parcel with merch. The address is erased afterwards | `orderId` → Order; `shipmentStatus`: open / sent / delivered / returned / cancelled; `recipientName`?; `streetAddress`?; `postalCode`?; `addressLocality`?; `addressCountry`; `trackingNumber`?; `dateSent`?; `dateDelivered`?; `dateErased`? |
| **ShippingRate** | Later | What posting costs, per country | `organizationId` ⇢ Organization; `addressCountry`; `priceInCents`; `priceCurrency` |
| **TrackingLink** | Phase 3 | A link that shows an organiser which poster or post sells | `musicEventId` ⇢ MusicEvent; `code`; `name` |
| **DiscountCode** | Phase 3 | Lowers the price of an order for one concert | `musicEventId` ⇢ MusicEvent; `code`; `kind`: percentage / amount; `appliesTo`: tickets / products / all; `value`; `validFrom`; `validThrough`; `maximumUses`; `uses`; `discountStatus`: active / paused |
| **Payment** | Phase 2 | One attempt to pay one part of an order. Its ID is the key at the provider | `orderId` → Order; `part`; `paymentShareId`? → PaymentShare (Later); `giftVoucherId`? → GiftVoucher (Later); `amountInCents`; `priceCurrency`; `paymentStatus`: open / complete / declined / cancelled; `providerReference`?; `declineReason`?; `amountRefundedInCents`; `providerFeeInCents` (Phase 3); `dateCompleted`? |
| **PaymentShare** | Later | What one companion pays: exactly one ticket | `orderId` → Order; `part`; `orderItemId` → OrderItem; `position`; `amountInCents`; `payerId`? ⇢ User; `tokenHash`, unique |
| **GiftVoucher** | Later | Money with a balance, to pay with | `codeHash`, unique; `initialAmountInCents`; `balanceInCents`; `priceCurrency`; `voucherStatus`: active / blocked; `purchaseOrderId`? → Order, unique |
| **GiftVoucherEntry** | Later | Every change of that balance. Only added | `giftVoucherId` → GiftVoucher; `kind`: issue / spend / return; `amountInCents`; `paymentId`? → Payment, unique; `refundId`? → Refund, unique |
| **Refund** | Phase 2 | Money back for one payment, whole or in part | `paymentId` → Payment; `amountInCents`; `feeInCents` (Phase 3); `shippingInCents` (Later); `providerFeeInCents` (Phase 3); `reason`: latePayment / eventCancelled / eventMoved / requested / upgraded; `refundStatus`: open / complete / failed; `attemptNumber`; `requestedByUserId`? ⇢ User; `refundRequestId`? → RefundRequest, unique (Phase 3); `refundBatchId`? → RefundBatch (Later); `failureReason`?; `dateCompleted`? |
| **RefundItem** | Phase 3 | Which tickets or pieces of merch were refunded. No rows only when the whole payment goes back | `refundId` → Refund; `ticketId`? ⇢ Ticket; `productUnitId`? ⇢ ProductUnit; `priceInCents`; `feeInCents` |
| **RefundRequest** | Phase 3 | A customer asks for their money back | `orderId` → Order; `requestedByUserId` ⇢ User; `reason`: cannotAttend / eventMoved / withdrawal / defective / other; `musicEventChangeId`? ⇢ MusicEventChange; `requestStatus`: open / approved / declined / withdrawn; `decidedByUserId`? ⇢ User; `dateDecided`? |
| **RefundRequestItem** | Phase 3 | Which tickets or pieces of merch. No rows means the whole order | `refundRequestId` → RefundRequest; `ticketId`? ⇢ Ticket; `productUnitId`? ⇢ ProductUnit |
| **RefundBatch** | Later | Refunds many orders in one action | `organizationId` ⇢ Organization; `musicEventId` ⇢ MusicEvent; `requestedByUserId` ⇢ User; `idempotencyKey`, unique; `batchStatus`: running / complete |
| **RefundBatchItem** | Later | One order in that action, done or skipped | `refundBatchId` → RefundBatch; `orderId` → Order; `itemStatus`: pending / done / skipped; `skipReason`? |
| **Announcement** | Phase 3 | A message from the organiser to everyone with a ticket | `musicEventId` ⇢ MusicEvent; `organizationId` ⇢ Organization; `audience`: everyone / ticketHolders / productBuyers; `subject`; `body`; `createdByUserId` ⇢ User; `announcementStatus`: draft / sending / sent / stopped; `dateSent`? |

### Notifications: what we told someone, on which channel, and did it arrive

| Table | When | What it is | Fields |
| :--- | :--- | :--- | :--- |
| **Notification** | Phase 2 | One fact for one person, such as your concert moved | `recipientUserId`? ⇢ User; `invitationId`? ⇢ OrganizationInvitation (Phase 3); `template`; `templateVersion`; `language`? (Later); `subjectKind`; `subjectId`; `data`; `key`, unique; `resendOfNotificationId`? → Notification |
| **Message** | Phase 2 | That fact on one channel: email, SMS, push, in the app | `notificationId` → Notification; `channel`: email / sms / push / inApp; `provider`?; `toRecipient`?; `priority`; `messageStatus`: queued / waiting / sending / sent / delivered / bounced / failed / cancelled; `attempts`; `nextAttemptDate`?; `dateSent`?; `dateRead`? |
| **MessageHistory** | Phase 2 | Each attempt, and each report of the provider | `messageId` → Message; `pushSubscriptionId`? → PushSubscription (Later); `kind`: attempted / accepted / delivered / bounced / failed; `providerEventId`?, unique; `error`? |
| **NotificationPreference** | Phase 3 | Which channel someone wants for which kind of message | `userId` ⇢ User; `category`: reminder / announcement / waitingList / marketing; `channel`: email / sms / push / inApp; `isEnabled` |
| **PushSubscription** | Later | A browser that may get push messages | `userId` ⇢ User; `sessionId` ⇢ Session; `endpoint`, unique; `keys`; `dateEnded`? |

### Files: images, exports and documents

| Table | When | What it is | Fields |
| :--- | :--- | :--- | :--- |
| **File** | Phase 3 | One stored file, and when it can go | `storageKey`, unique; `organizationId`? ⇢ Organization; `createdByUserId`? ⇢ User; `purpose`: image / export / document / model; `mediaType`; `sizeInBytes`; `checksum`; `fileStatus`: pending / ready / rejected / deleting / deleted; `dateAttached`?; `expires`? |

### Billing: what we owe organisers, and invoices

| Table | When | What it is | Fields |
| :--- | :--- | :--- | :--- |
| **PayoutAccount** | Phase 3 | Where an organiser gets paid (simulated) | `organizationId` ⇢ Organization; `holderName`; `maskedNumber`; `providerReference`; `accountStatus`: pending / verified / closed |
| **Promotion** | Later | An organiser pays for a marked place in the search results | `organizationId` ⇢ Organization; `musicEventId` ⇢ MusicEvent; `priceInCents`; `priceCurrency`; `validFrom`; `validThrough`; `promotionStatus`: scheduled / active / ended / cancelled |
| **BalanceEntry** | Phase 3 | One amount an organiser earned or owes. Only added | `organizationId` ⇢ Organization; `musicEventId` ⇢ MusicEvent; `kind`: sale / organizerFee / refund / feeReturned / paymentCost / promotion / correction; `amountInCents`; `priceCurrency`; `sourceId`; `payoutId`? → Payout |
| **Payout** | Phase 3 | One transfer to an organiser, after the concert | `organizationId` ⇢ Organization; `payoutAccountId` → PayoutAccount; `amountInCents`; `priceCurrency`; `payoutStatus`: open / complete / failed; `attemptNumber`; `dateCompleted`? |

### Support: questions of customers, and our answers

| Table | When | What it is | Fields |
| :--- | :--- | :--- | :--- |
| **SupportCase** | Phase 3 | A question, about an order or not | `caseNumber`, unique; `userId` ⇢ User; `orderId`? ⇢ Order; `topic`; `caseStatus`: open / waitingForCustomer / closed; `assignedUserId`? ⇢ User; `dateClosed`? |
| **SupportCaseMessage** | Phase 3 | What was said, or a note for colleagues only | `supportCaseId` → SupportCase; `authorUserId` ⇢ User; `visibility`: customer / internal; `text` |

## Fees and Refunds
These rules shaped the later tables. All money is simulated. The RFCs of Phase 3 work them out.

**Fees**
- An organiser starts with a low fee: 2% and €0.49 per ticket, for its first three concerts of up to 1,000 tickets each. After that it is 4% and €0.99.
- A concert keeps the fee that was agreed when it was published.
- The customer pays the fee, unless the organiser takes it over.
- Merch follows the same rule. Free merch has no fee.
- Later, an organiser can pay for a place in the search results. It is always marked as paid.

**Refunds**

| What happens | What goes back |
| :--- | :--- |
| **A concert is cancelled, or it moves and the customer can't come** | Everything, including our fee. The organiser pays what the payments really cost |
| **The customer is ill, and the owner agrees** | The price. Our fee stays |
| **The customer upgrades a ticket** | The price and the fee of the first ticket |
| **A ticket comes with a free shirt that was already collected** | The full price of the ticket, paid by the organiser |
| **A ticket comes with a free shirt that wasn't collected** | The price of the ticket. The shirt is cancelled too |
| **The order was paid with a gift voucher and a card** | First to the card, the rest to the voucher |
| **Companions split the payment** | To the companion who paid for that ticket |

**To check first:** what the law says about merch that someone sends back, such as whether our fee and the shipping costs must go back too.

## What We Left Out
Nobody asked for these yet, and they can be added without changing the tables of Phase 2:
- **For customers:** tours as one item, following an artist, selling a ticket to someone else.
- **For organisers:** presale codes, invoices and tax, prices that rise with demand, webhooks.
- **For the platform:** a limit per customer over several orders, and chargebacks (when a bank takes a payment back).

The list for a waiting room is not here either, because it would be an app of its own.
