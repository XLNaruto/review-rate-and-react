# Rate + React × Square: Module Workflow

How a Square sale becomes a customer reaction linked to the real order.

**Sources (same folder):** `Rate_React_Square_POS_Complete_Spec.pdf` (the spec) and `Square moc ups .pdf` (the mockups).
Where they disagree, this file follows the spec. See [section 12](#12-confirm-before-building).

**Status:** this is the workflow to build. No Square integration was found in the three frontend projects. The backend has not been checked.

## Contents

1. [Main rules](#1-main-rules)
2. [Full flow](#2-full-flow)
3. [Vendor setup](#3-vendor-setup)
4. [Every sale: the invite decision](#4-every-sale-the-invite-decision)
5. [Invite channels](#5-invite-channels)
6. [Customer reaction page](#6-customer-reaction-page)
7. [Linking a reaction to an order](#7-linking-a-reaction-to-an-order)
8. [Dashboard and cases](#8-dashboard-and-cases)
9. [Refunds, errors and special cases](#9-refunds-errors-and-special-cases)
10. [API endpoints](#10-api-endpoints)
11. [Work by project and build order](#11-work-by-project-and-build-order)
12. [Confirm before building](#12-confirm-before-building)
13. [Test checklist](#13-test-checklist)

---

## 1. Main rules

- Access to Square is **read-only**. We never write anything to Square.
- Card numbers are never read or stored. Card brand at most.
- A single-use link works **once** and expires **10 days after payment**.
- Opening a link records nothing. A reaction is saved only when the customer finishes.
- Rewards are for **any** answer, never only for a positive one.
- Nothing is sent to a customer from a case without **manager approval**.
- Square tokens stay encrypted on the backend, never in the browser or logs.

## 2. Full flow

```mermaid
flowchart TD
    A[Customer pays in Square] --> B[Square sends payment.updated: COMPLETED]
    B --> C{Signature valid?}
    C -- No --> C1[Return 401, log it, store nothing from the event]
    C -- Yes --> D{Event already received?}
    D -- Yes --> D1[Ignore duplicate]
    D -- No --> E[Fetch the order and save it]
    E --> F{Passes invite rules?}
    F -- No --> F1[Skip and save the reason]
    F -- Yes --> G[Create single-use link]
    G --> H[Send or show the invite]
    H --> I[Customer reacts]
    R[Customer scans the receipt QR] --> R1[Enters receipt number]
    R1 --> I
    I --> J[Link reaction to the order]
    J --> K[Update dashboard]
    K --> L{Negative and strength 4 or 5?}
    L -- No --> M[Done]
    L -- Yes --> N[Open a case]
    N --> O[Manager follows up]
    O --> P[Measure again after 30 days]
```

The receipt QR is a separate path: it is on every receipt, so sampling and the repeat-invite limit do not block it.

**Speed targets:** answer the webhook and decide the invite within 2 seconds. Show a reaction on the dashboard within 10 seconds.

## 3. Vendor setup

Done once by an Owner or Admin. Square is available on the Professional and Organization plans; Essentials shows an upgrade prompt.

| Step | Vendor does | System does |
|---|---|---|
| 1. Choose industry | Picks a preset | Suggests moments, drivers and permissions |
| 2. Connect | Signs in to Square and approves | Stores encrypted tokens and creates the webhook subscription |
| 3. Match locations | Confirms each match | Suggests by name and address (0.85 or more) |
| 4. Match items | Reviews unclear items | Suggests at 0.80, auto-matches at 0.95 |
| 5. Map the journey | Confirms devices, stages and staff areas | Reads order sources, fulfillment and devices |
| 6. Link reactions to orders | Chooses match methods and time window | Applies exact and likely matching |
| 7. Import history | Waits for the import | Loads 90 days of orders, payments and refunds |
| 8. Go live | Sends a test sale, completes the checklist | Shows "Connected" after the first verified webhook |

Subscribe to webhooks **before** starting the history import, so no sale is missed.

### Square permissions

| Permission | When |
|---|---|
| `MERCHANT_PROFILE_READ`, `PAYMENTS_READ`, `ORDERS_READ`, `ITEMS_READ` | Required |
| `CUSTOMERS_READ` | Only when text or email links are on |
| `LOYALTY_READ`, `INVENTORY_READ` | Recommended |
| `EMPLOYEES_READ`, `TIMECARDS_READ` | Optional |
| `APPOINTMENTS_READ`, `SUBSCRIPTIONS_READ`, `INVOICES_READ`, `GIFTCARDS_READ`, `DEVICES_READ` | By industry preset |

### Default settings

| Setting | Default |
|---|---|
| Link validity | 10 days from payment |
| Sampling | 20% of sales |
| Repeat-invite limit | One per member every 7 days |
| Privacy mode | Confidential |
| Staff names | Off |
| Case opens at | Negative reaction, strength 4 or more |
| Rewards | Off |
| Likely-match window | 20 minutes (5 to 60) |
| Re-measure | After 30 days (14, 30 or 60) |

### Before a campaign can go live

- [ ] Square is connected with the required permissions
- [ ] Locations are matched
- [ ] Reactions are chosen from the Rate + React library
- [ ] Privacy mode is chosen
- [ ] Sampling is suitable and any reward is neutral
- [ ] An action owner is named
- [ ] A re-measure date is set
- [ ] The receipt link is added in Square for each location that uses receipt QR

## 4. Every sale: the invite decision

Check in this exact order. Stop at the first match.

| Order | Check | Result |
|---|---|---|
| 1 | Campaign is not live | Skip: `draft` |
| 2 | Void, $0, gift card, test or refunded sale | Skip: `excluded` |
| 3 | Member was invited within the last 7 days | Skip: `frequency_cap` |
| 4 | Sale is outside the sampling percentage | Skip: `sampling` |
| 5 | None of the above | Create the link and invite |

- Sampling uses a hash of the transaction ID, so a repeated webhook always gets the same decision.
- The repeat-invite limit needs a loyalty or phone reference. Anonymous sales use sampling only.
- For split payments, make one decision per order, once it is paid in full.

## 5. Invite channels

| Channel | Link type | Match |
|---|---|---|
| Square receipt, printed or digital | Same link for the whole location, plus receipt number | Exact |
| Text or email (consent needed) | Single-use | Exact |
| NFC tap (within 2 minutes of the sale) | Single-use | Exact |
| Customer display or tablet | Single-use | Exact |
| Square Online redirect | Single-use | Exact |
| Kiosk QR | Same link for the whole location, plus receipt number; opens on the customer's phone | Exact with a receipt number |
| Counter or device QR | Place and time | Likely |
| Table QR | Ticket name and time | Likely |

### Receipt QR flow

Square cannot print a different QR for each sale, so the customer proves the purchase with the receipt number.

1. Customer scans the QR and opens the location's page.
2. Customer enters the receipt number.
3. Backend finds that number at that location within the last 10 days.
4. If two payments share the number, the page also asks for the total.
5. Backend creates a single-use session and the reaction page opens.

Five wrong tries on one device pauses it for 15 minutes.

## 6. Customer reaction page

Target time: about 10 seconds. No login and no personal data.

1. **Receipt number** (receipt QR only)
2. **Reaction**: only those the vendor picked
3. **Strength**: 1 Slight, 2 Mild, 3 Moderate, 4 Strong, 5 Very strong
4. **One driver**: what influenced it most, for example wait time
5. **Text**: optional, can be skipped
6. **Thank you**: shows "Verified purchase" for exact matches, and points if rewards are on

| Situation | Message |
|---|---|
| Already answered | This link already has a reaction. |
| Expired | This link has expired. Links last 10 days after payment. |
| Refunded or voided | Thanks, this link has closed. |

The page must work at 320 px wide, have tap targets of at least 44 px, and be labeled for screen readers.

## 7. Linking a reaction to an order

1. **Try exact first:** signed token or receipt number.
2. **Then likely:** same location, same device, counter or ticket name, within the time window.
3. **Several possible orders:** choose the closest payment time and lower the confidence.
4. **Below 50% confidence:** do not link.

- Only exact matches count as a **Verified purchase**.
- One order can have many reactions, but one reaction links to at most one order.
- Run matching when the reaction arrives and when the order closes. Re-run on order updates for 24 hours.
- Vendors can unlink or relink a match, and every change is logged.

**Link states:** `issued` → `opened` → `submitted`. Other endings: `expired`, `skipped`, `revoked`.

## 8. Dashboard and cases

**Main numbers**

| Metric | Meaning |
|---|---|
| EXI Pulse | 50 + 50 × average of (reaction value × strength ÷ 5) |
| Response rate | Reactions per 100 completed orders |
| Link rate | Linked reactions ÷ all reactions |
| Verified purchases | % of reactions with an exact match |
| Spend by reaction | Average order total per reaction, without tax and tips |

Show the sample size on every chart. Mark fewer than 30 linked reactions as "small sample", and hide groups under 10.

**Case flow**

1. A negative reaction with strength 4 or 5 opens a case with an owner.
2. Customer matched, in Confidential or Identifiable mode: a reply is drafted. The manager approves, edits or skips it.
3. Customer anonymous or not matched: internal task only, with no customer contact.
4. When the case is completed, a re-measure is scheduled.

Any refund or credit is made in Square by the vendor, because we never write to Square.

## 9. Refunds, errors and special cases

| Situation | What to do |
|---|---|
| Full refund before a reaction | Close the link |
| Partial refund before a reaction | Keep the link open |
| Refund after a reaction | Keep the reaction, adjust totals and mark as refunded |
| Late webhook | Create the invite on arrival; 10 days still count from payment |
| Tip or total changes | Use the final paid total; do not create a second invite |
| Location not matched | Hold the events and show "needs mapping" |
| Required permission missing | Show it in Admin and send no invites until fixed |
| Vendor disconnects in Square | Stop calls and invites, mark Disconnected, alert the owner |
| Customer deleted in Square | Delete or de-link their contact data |
| Missed events | Nightly job compares yesterday's orders and fills gaps; alert if over 1% |

## 10. API endpoints

These are the names in the client's spec. **To build the APIs, use [SQUARE_API.md](SQUARE_API.md)**, which matches the current screens and includes the receipt number check.

| Endpoint | Purpose |
|---|---|
| `POST /v1/connectors/square/webhook` | Receive Square events |
| `POST /v1/invites` | Decide and create an invite |
| `GET /c/{token}` | Open the reaction page |
| `GET /v1/invites/{token}` | Get the link state |
| `POST /v1/reactions` | Save a reaction (send an `Idempotency-Key`) |
| `POST /v1/nfc/tap` | Find the latest sale for an NFC tag |

`POST /v1/reactions` returns `201` when saved, `409` when the link is already used and `410` when it has expired.

```json
{
  "token": "8H4PSE",
  "reaction": "frustrated",
  "intensity": 5,
  "driver": "Wait time",
  "text": "Long line at lunch."
}
```

**Main Square events:** `payment.updated`, `order.updated`, `order.fulfillment.updated`, `refund.created`, `refund.updated`, `catalog.version.updated`, `customer.deleted`, `oauth.authorization.revoked`.

The spec does not define an endpoint for the receipt number check; see [SQUARE_API.md](SQUARE_API.md#32-check-a-receipt-number).

## 11. Work by project and build order

| Project | Already there | To add |
|---|---|---|
| Backend | Not checked | Square login, webhooks, order storage, invites, matching, cases |
| `app-rate-and-react` (vendor) | API & Integration page, Live Alerts | Square card, setup steps, Square dashboard, sync health, cases |
| `review-rate-and-react` (customer) | Reactions, 1 to 5 rating, `/l/:token` links | Receipt number screen, driver question, closed-link messages |
| `Rate-React` (admin) | API & Integrations page | Industry presets and plan access, if managed here |

**Suggested order**

1. Backend: Square sandbox connection, webhooks and order storage
2. Vendor app: connect and setup steps
3. Backend and customer page: invites, receipt number and reactions
4. Backend: matching
5. Vendor app: dashboard and sync health
6. Vendor app: cases and re-measure
7. Full test in the sandbox, then go live

The spec provides for a sale simulator that posts the same webhook, so the flow can be tested without a live seller.

## 12. Confirm before building

### The two PDFs disagree

| Topic | Spec (used here) | Mockups |
|---|---|---|
| Link validity | 10 days | 24 hours, or 7 days in a developer note |
| Sampling | 20% | 40% in the example |
| Repeat-invite limit | 7 days | 14 days in the example |
| Points | Kept in Rate + React only | Added to the vendor's own rewards |
| Release | Everything together | In phases |

### Team decisions still open

- Short-link domain and who owns it
- Text and email provider, and the consent wording
- What customers can do with points
- How long sales and reaction data is kept
- Who adds the receipt link in each vendor's Square account

### Check in the Square sandbox

- Whether order events fire for sales made in the Point of Sale app
- What the receipt number looks like, and whether it prints on every receipt type
- Token lifetime, signature details and rate limits
- How to know when an appointment is finished

## 13. Test checklist

- [ ] The same webhook sent three times creates one invite decision
- [ ] A bad webhook signature returns 401 and stores nothing from the event
- [ ] Sampling at 0% creates no single-use links
- [ ] A member invited in the last 7 days gets no second invite
- [ ] A link works on day 9 and is expired on day 11
- [ ] Using a link twice shows "already has a reaction"
- [ ] Opening a link without finishing records nothing
- [ ] A full refund before the reaction closes the link
- [ ] Four people can react to one order from four phones
- [ ] A likely match never shows as a verified purchase
- [ ] A reaction appears on the dashboard within 10 seconds
- [ ] A strong negative reaction opens a case, and no message goes out without approval
- [ ] Anonymous mode stores no loyalty reference and opens internal tasks only
- [ ] With staff names off, no staff name appears on any screen or export
- [ ] No card data is stored or logged
- [ ] No write call is ever made to Square
