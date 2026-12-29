# Square module: APIs to build

For the **backend developer**. These are the APIs the current Square screens need, in the review panel (customer) and the vendor panel. The screens are built and run on Square Sandbox and sample data until these APIs exist.

- **Paths and names are proposals.** If you change one, tell the frontend team. Fields marked **new** are not used by the frontend yet; we will add them when we connect the API.
- **Check what already exists first.** This file was written from the frontend code and the client's PDFs, without seeing the backend.
- "Spec p.9" is the page number printed in `Rate_React_Square_POS_Complete_Spec.pdf`.

## Contents

1. [All APIs at a glance](#1-all-apis-at-a-glance)
2. [Common rules](#2-common-rules)
3. [Review panel APIs](#3-review-panel-apis)
4. [Vendor panel APIs](#4-vendor-panel-apis)
5. [Square connection and webhooks](#5-square-connection-and-webhooks)
6. [Where each field comes from in Square](#6-where-each-field-comes-from-in-square)
7. [What to store](#7-what-to-store)
8. [Later APIs](#8-later-apis)
9. [Decide before building](#9-decide-before-building)
10. [Test checklist](#10-test-checklist)

---

## 1. All APIs at a glance

| # | API | Used by | Step |
|---|---|---|---|
| 1 | [`GET public/square/stores/{code}`](#31-get-a-store) | Review page, kiosk QR | 3 |
| 2 | [`POST public/square/stores/{code}/receipts/verify`](#32-check-a-receipt-number) | Receipt number screen | 3 |
| 3 | [`POST public/square/stores/{code}/visits`](#33-start-a-review-without-a-receipt) | "Review without a receipt" | 3 |
| 4 | [`POST public/square/reviews`](#34-save-a-review) | Send button | 3 |
| 5 | [`GET /vendor/square/connection`](#41-connect-and-disconnect) | Every Square tab, API & Integration page | 1 |
| 6 | [`POST /vendor/square/connect`](#41-connect-and-disconnect) | Connect, Re-authorize | 1 |
| 7 | [`GET /square/oauth/callback`](#41-connect-and-disconnect) | Square sends the vendor back here | 1 |
| 8 | [`DELETE /vendor/square/connection`](#41-connect-and-disconnect) | Disconnect button | 1 |
| 9 | [`GET /vendor/square/account`](#42-get-the-account) | Connection, Locations, Invites | 1 |
| 10 | [`GET /vendor/square/items`](#43-get-the-items) | Products, Campaign rules, Insights | 1 |
| 11 | [`GET /vendor/square/sales`](#44-get-the-sales) | Overview, Insights, Cases, Activity | 1 |
| 12 | [`GET` and `PATCH /vendor/square/settings`](#45-get-and-save-the-settings) | Locations, Products, Invites, Rules, Cases | 2 |
| 13 | [`GET /vendor/square/answers`](#46-get-the-answers) | Insights, Cases | 4 |
| 14 | [`PATCH /vendor/square/answers/{id}`](#47-mark-a-case-as-handled) | "Mark as handled" | 4 |
| 15 | [`POST /webhooks/square`](#52-webhook) | Square itself | 1 |

**Steps, in build order**

1. Connect Square and store its sales
2. Save the vendor's settings and create store codes
3. Receipt review: the basic flow then works from receipt to saved review
4. Show the reviews to the vendor

## 2. Common rules

| Topic | Rule |
|---|---|
| Review panel calls | Public, no login. Header `x-authorization: <app token>`, like the other `public/…` APIs |
| Vendor panel calls | The signed-in vendor. Take the vendor from the session, never from the request |
| Format | JSON, `snake_case` |
| Success | The object itself, or `{ "data": … }` |
| Error | `{ "error": "CODE", "message": "Text", "details": {} }`. The frontend reads `error`, so keep the codes stable |
| Money | Whole number in the currency's smallest unit: `2189` is $21.89, and in JPY it is ¥2189 |
| Time | ISO 8601 with offset, for example `2026-12-29T09:20:00Z` |
| Too many calls | `429` with a `Retry-After` header |

**Never:**
- write to Square. The whole integration is read-only (Spec p.3)
- send a Square token to a browser, a log or an error message
- store card numbers
- put Square's payment or order IDs in a public link or a public response

## 3. Review panel APIs

```
Scan QR (receipt or kiosk) → /s/L014
  → 1. Get the store
  → 2. Check the receipt number     or   3. Start without a receipt
  → 4. Save a review  (once for the whole purchase, once per product)
```

The kiosk only shows a QR code of `/s/{code}`. It needs API 1 and nothing else. **No recent-orders API is needed.**

### 3.1 Get a store

`GET public/square/stores/{code}`

`code` is our own store code, such as `L014`. It is not Square's location ID. Accept upper and lower case.

**200**

```json
{
  "code": "L014",
  "business_name": "Harbor Coffee Co.",
  "location_name": "Store 014",
  "currency": "USD",
  "reactions": [
    {
      "id": "love",
      "label": "Love",
      "feeling": "love",
      "icon": "https://cdn.example.com/reactions/love.svg",
      "color": "#FFE1E2"
    }
  ],
  "drivers": ["Food quality", "Wait time", "Other"],
  "item_drivers": ["Taste", "Freshness", "Other"],
  "visit_drivers": ["Staff friendliness", "Prices", "Other"],
  "visit_item_drivers": ["Price", "Availability", "Other"],
  "privacy_mode": "confidential",
  "reward_points": null
}
```

| Field | Meaning |
|---|---|
| `currency` | **New.** The location's currency |
| `reactions` | The vendor's active reactions, in display order. `id`, `label`, `icon` and `color` can come from the existing reaction library |
| `reactions[].feeling` | Completes "How strongly did you feel …?", for example "frustrated". Not in the library today; use the label in lower case until it is |
| `drivers` | Reasons for the whole purchase, from the vendor's campaign rule |
| `item_drivers` | Reasons for one product |
| `visit_drivers`, `visit_item_drivers` | The same two lists for a customer without a receipt |
| `privacy_mode` | `anonymous`, `confidential` (default) or `identifiable` |
| `reward_points` | `null` when rewards are off (default) |

The vendor panel has no setting yet for the last three driver lists. Until it does, return a default list for the vendor's industry.

| Error | When |
|---|---|
| `404 SQUARE_STORE_NOT_FOUND` | Unknown code, location not matched, or Square disconnected |

### 3.2 Check a receipt number

`POST public/square/stores/{code}/receipts/verify`

```json
{ "receipt_number": "CGP7", "total_cents": null, "device_id": "b7c1…" }
```

| Field | Meaning |
|---|---|
| `receipt_number` | As typed. Trim it and ignore upper and lower case |
| `total_cents` | `null` at first. Sent only after the answer `need_total` |
| `device_id` | **New.** A random ID the review panel keeps in the browser, to count wrong tries |

**What to do**

1. If this device is paused, answer `paused`.
2. Search **our own database** for a completed payment at this store with this receipt number. Do not search Square on every call.
3. Several found: answer `need_total`, or use `total_cents` to choose one.
4. None found: count a wrong try and answer `not_found`. The fifth wrong try pauses the device for 15 minutes.
5. Found: check that it was paid in the last 10 days and was not fully refunded or voided.
6. Create a session and return the products.

**Always answer 200**, with one of these values of `status`:

| `status` | Extra fields | Customer sees |
|---|---|---|
| `ok` | `session` | The product list |
| `not_found` | `tries_left` | "We couldn't find that receipt number" |
| `need_total` | – | A field for the receipt total |
| `paused` | `retry_at`, in **milliseconds** (Unix time) | When to try again |
| `answered` | – | "This link already has a reaction." |
| `expired` | – | "This link has expired." |
| `closed` | – | "Thanks, this link has closed." (refunded or voided) |

```json
{
  "status": "ok",
  "session": {
    "token": "opaque-random-token",
    "total_cents": 2189,
    "items": [
      {
        "id": "line-1",
        "name": "Latte",
        "note": "Large, Oat milk",
        "quantity": 1,
        "total_cents": 525
      }
    ]
  }
}
```

- `token`: random and hard to guess. The backend keeps which payment it belongs to.
- `items[].id`: the line on the order. The backend must also remember the line's Square product, so that the review counts for the right product.
- `items[].total_cents`: price of the whole line before discount and tax, as printed on the receipt.
- `answered` means there is nothing left to review: the whole purchase and every product already have a review.
- A pause must survive a page refresh. Also limit calls per IP address, because a customer can clear the `device_id`.

### 3.3 Start a review without a receipt

`POST public/square/stores/{code}/visits`, with an empty body.

**201**: a session like the one above, with the products the store sells.

```json
{
  "token": "opaque-random-token",
  "total_cents": null,
  "items": [
    { "id": "SQUARE_ITEM_ID", "name": "Latte", "note": null, "quantity": 1, "total_cents": 525 }
  ]
}
```

- `total_cents: null` on the session tells the page that this is not a verified purchase. It is required.
- `total_cents: null` on an item means that it has several prices.
- Leave out archived items, gift cards and items the vendor ignored.
- These reviews are saved as **unverified**, and get no points.
- This API is not in the client's PDFs. See [section 9](#9-decide-before-building).

### 3.4 Save a review

`POST public/square/reviews`, with header `Idempotency-Key: <uuid>` (**new**).

```json
{
  "token": "opaque-random-token",
  "item_id": null,
  "reaction_id": "frustrated",
  "strength": 5,
  "driver": "Wait time",
  "comment": "Long line at lunch.",
  "device_id": "b7c1…"
}
```

| Field | Rule |
|---|---|
| `item_id` | `null` for the whole purchase or visit, otherwise an `items[].id` of this session |
| `reaction_id` | One of the store's reactions |
| `strength` | 1 to 5 |
| `driver` | One of the reasons the page showed |
| `comment` | Optional, at most 500 characters |
| `device_id` | **New.** Same value as in 3.2 |

**201**

```json
{ "id": "review-id", "verified": true, "reward_points": null }
```

| Error | When |
|---|---|
| `400 VALIDATION_ERROR` | A field is wrong. `details`: `[{ "field", "code", "message" }]` |
| `404 SQUARE_SESSION_NOT_FOUND` | Unknown token |
| `409 SQUARE_ALREADY_ANSWERED` | This purchase or product already has a review in this session |
| `410 SQUARE_LINK_EXPIRED` | More than 10 days after payment |
| `410 SQUARE_LINK_CLOSED` | Refunded or voided in the meantime |

- The same `Idempotency-Key` again must return the first result and save nothing. A double tap or a retry then gives one review.
- Opening the page or a link must never save a review.
- `verified` is `true` only when the session came from a receipt.
- Save the reaction's label and value with the review, so later changes to the library do not change old reviews.

## 4. Vendor panel APIs

Reading needs the permission `integration:view`, changing needs `integration:edit`. Only an **Owner or Admin** may connect or disconnect (Spec p.5).

Every vendor API except the connection ones in 4.1 answers `409 SQUARE_NOT_CONNECTED` when there is no connection.

### 4.1 Connect and disconnect

**`GET /vendor/square/connection`** is called first on every Square page. Answer from the database and do not call Square, so that it is fast.

```json
{
  "status": "connected",
  "permissions": ["MERCHANT_PROFILE_READ", "PAYMENTS_READ", "ORDERS_READ", "ITEMS_READ"],
  "connected_at": "2026-12-29T09:20:00Z",
  "connected_by": "Dana Smith"
}
```

| `status` | Meaning |
|---|---|
| `not_connected` | Never connected, or disconnected. `permissions` is `[]`, the other two are `null` |
| `pending` | Approved, but no event has arrived from Square yet |
| `connected` | Approved, and at least one verified event has arrived |
| `expired` | The token no longer works, and the vendor must reconnect |

`permissions` are the ones Square really gave, which can differ from the ones we asked for.

**`POST /vendor/square/connect`** starts the approval, also to re-authorize or to change permissions. Same pattern as `/vendor/connected-apps/{app}/connect`.

```json
{ "permissions": ["MERCHANT_PROFILE_READ", "PAYMENTS_READ", "ORDERS_READ", "ITEMS_READ", "LOYALTY_READ"] }
```

Accept only the read permissions in [5.1](#51-permissions-to-ask-for), otherwise answer `400 VALIDATION_ERROR`. The answer is the address of Square's approval page:

```json
{ "auth_url": "https://connect.squareup.com/oauth2/authorize?…" }
```

**`GET /square/oauth/callback?code=…&state=…`** is opened by Square, not by our frontend.

1. Check `state`. It must be random, belong to this vendor and work once.
2. Exchange `code` for tokens and store them encrypted.
3. Start the first import.
4. Send the browser to the vendor panel: `/api-integration/square?tab=connection&connect=success`, or `cancelled` or `failed`. When the vendor clicks Deny, Square opens the callback with an `error` instead of a `code`.
5. If this was a re-authorization that was cancelled or failed, keep the old connection.

**`DELETE /vendor/square/connection`** with `{ "keep_orders": true }` cancels the token at Square, stops all calls and answers `204`. With `false`, imported orders and their links to reviews are also deleted within 30 days (Spec p.24). Keep the reviews, the store codes and the settings.

### 4.2 Get the account

`GET /vendor/square/account`

```json
{
  "business_name": "Harbor Coffee Co.",
  "merchant_id": "MLSAMPLE0014",
  "item_count": 312,
  "locations": [
    {
      "id": "SQUARE_LOCATION_ID",
      "name": "Store 014",
      "address": "1600 Pennsylvania Ave NW, Washington, DC",
      "timezone": "America/New_York",
      "currency": "USD",
      "active": true,
      "store_code": "L014",
      "review_url": "https://example.com/s/L014",
      "kiosk_url": "https://example.com/kiosk/L014"
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `store_code` | **New.** Our own code. `null` until the location is matched |
| `review_url` | **New.** For the receipt QR. `https`, at most 255 characters, which is Square's limit |
| `kiosk_url` | **New.** The full-screen QR page for a kiosk |

**A store code must be unique across all vendors and never change**, because it is printed on receipts. Keep it when the vendor changes the match or reconnects.

### 4.3 Get the items

`GET /vendor/square/items`: an array of all items, without archived ones.

```json
[
  {
    "id": "SQUARE_ITEM_ID",
    "name": "Latte",
    "category": "Coffee",
    "gift_card": false,
    "variations": [
      { "id": "SQUARE_VARIATION_ID", "name": "Large", "price": 525, "currency": "USD" }
    ]
  }
]
```

- `category` can be `null`.
- `price` is `null` when staff type it in at the sale.
- Always send the variations: **a sale names the variation, not the item.**

### 4.4 Get the sales

`GET /vendor/square/sales?from=…&to=…`: an array, newest first. Default: the last 30 days at all locations.

One entry is **one completed payment**. A split bill is several entries with the same `order_id`.

```json
[
  {
    "id": "SQUARE_PAYMENT_ID",
    "order_id": "SQUARE_ORDER_ID",
    "location_id": "SQUARE_LOCATION_ID",
    "paid_at": "2026-12-29T09:20:00Z",
    "receipt_number": "CGP7",
    "total": 2189,
    "tax_and_tip": 179,
    "discount": 0,
    "currency": "USD",
    "refunded_amount": 525,
    "refunds": [
      { "id": "SQUARE_REFUND_ID", "refunded_at": "2026-12-29T11:00:00Z", "amount": 525, "reason": "Wrong order" }
    ],
    "source": "SQUARE_POS",
    "tender": "CARD",
    "fulfillment": null,
    "device": "Front counter",
    "items": [
      {
        "name": "Latte",
        "quantity": "1",
        "variation_id": "SQUARE_VARIATION_ID",
        "gift_card": false,
        "total": 525
      }
    ]
  }
]
```

- These can be `null`: `order_id`, `receipt_number`, `source`, `tender`, `fulfillment`, `device` and a refund's `reason`.
- `refunds` is an empty array when there are none.
- `quantity` is text, as Square sends it, because it can be `"0.5"`.
- `items[].total` is after discount and without tax. This differs from the receipt check in 3.2.
- `variation_id` is `null` for a custom amount.
- `fulfillment` is `PICKUP`, `DELIVERY` or `SHIPMENT`; `null` for a counter sale.
- **Large stores:** the screens load all 30 days at once today. Agree on paging with us before a store with thousands of sales connects.

### 4.5 Get and save the settings

`GET /vendor/square/settings`. Return the defaults when nothing was saved.

```json
{
  "version": 7,
  "location_matches": { "SQUARE_LOCATION_ID": "rate-react-location-id" },
  "item_matches": { "SQUARE_ITEM_ID": "rate-react-product-id", "OTHER_ITEM_ID": "ignored" },
  "invite_methods": { "SQUARE_LOCATION_ID": { "receipt": true, "kiosk": true } },
  "rules": [
    {
      "id": "rule-uuid",
      "name": "Restaurant visit",
      "trigger": "payment",
      "location_id": null,
      "source": null,
      "item_id": null,
      "min_total": 0,
      "discounted_only": false,
      "sample": 20,
      "repeat_days": 7,
      "drivers": ["Food quality", "Wait time"],
      "on": true
    }
  ],
  "case_strength": 4
}
```

| Field | Meaning | Default |
|---|---|---|
| `version` | **New.** Goes up on every save | 1 |
| `location_matches` | Square location → Rate + React location | `{}` |
| `item_matches` | Square item → Rate + React product, or the text `ignored` | `{}` |
| `invite_methods` | Per Square location. Keys: `receipt`, `message`, `display`, `online`, `handoff`, `kiosk`, `counter` | `receipt` on, others off |
| `rules` | **Order matters:** a sale uses the first rule that is on and fits | `[]` |
| `rules[].trigger` | `payment`, `pickup` or `refund` | – |
| `rules[].location_id`, `source`, `item_id` | Filters with Square IDs and values. `null` means any | – |
| `rules[].min_total` | Smallest unit of the currency. `0` means no minimum | – |
| `rules[].sample` | Percent of fitting sales that get an invite | – |
| `rules[].repeat_days` | Days before the same customer is asked again. `0` means no limit | – |
| `case_strength` | A negative answer of at least this strength opens a case, 1 to 5 | 4 |

`PATCH /vendor/square/settings`: send `version` and only the fields that changed. Each field sent replaces the old value completely.

```json
{ "version": 7, "case_strength": 5 }
```

Answer `200` with all settings and the new `version`.

| Error | When |
|---|---|
| `409 SQUARE_SETTINGS_CHANGED` | `version` is old because someone else saved first |
| `400 VALIDATION_ERROR` | For example a location or product of another vendor |

Matching a location for the first time creates its `store_code`. Record who changed what in the activity log.

### 4.6 Get the answers

`GET /vendor/square/answers?from=…&to=…`: an array of the reviews linked to a sale in that period.

```json
[
  {
    "id": "review-id",
    "sale_id": "SQUARE_PAYMENT_ID",
    "item_id": null,
    "reaction": "Frustrated",
    "value": -0.8,
    "strength": 5,
    "driver": "Wait time",
    "text": "Long line at lunch.",
    "match": "exact",
    "case_handled": false,
    "created_at": "2026-12-29T09:31:00Z"
  }
]
```

| Field | Meaning |
|---|---|
| `sale_id` | The `id` from the sales API |
| `item_id` | **New.** The Square item reviewed. `null` for the whole purchase |
| `value` | From −1 (negative) to +1 (positive). **The reaction library needs this new field.** Scores and cases do not work without it |
| `match` | `exact`: receipt number or single-use link. `likely`: by place and time |
| `case_handled` | **New.** See 4.7 |
| `created_at` | **New** |

- Keep the review when a sale is refunded.
- Leave out reviews without a receipt. They have no sale, and the current screens cannot show them yet.
- The frontend calculates the scores: `EXI Pulse = 50 + 50 × average(value × strength ÷ 5)`. It hides groups with fewer than 10 answers.

### 4.7 Mark a case as handled

`PATCH /vendor/square/answers/{id}` with `{ "case_handled": true }`, or `false` to reopen it. Answer `200` with the answer.

A case is an answer with a negative `value` and a `strength` of at least `case_strength`. No separate table is needed for the current screen.

## 5. Square connection and webhooks

### 5.1 Permissions to ask for

| Permission | When |
|---|---|
| `MERCHANT_PROFILE_READ`, `PAYMENTS_READ`, `ORDERS_READ`, `ITEMS_READ` | Always |
| `LOYALTY_READ`, `INVENTORY_READ` | Recommended |
| `CUSTOMERS_READ` | Only when text or email invites are on |
| `EMPLOYEES_READ`, `DEVICES_READ` | Optional |

Never ask for a permission that ends in `_WRITE`.

- Use `state` and PKCE (Spec p.5). Square treats PKCE and client-secret refresh tokens differently, so check Square's current OAuth documentation first.
- Access tokens expire. Refresh them with a daily job, before they expire. They live 30 days, and Square advises refreshing them every 7 days or sooner.
- A working Sandbox example, with a client secret and without PKCE, is `dev/squareConnection.ts` in the vendor repo. It is for local testing only: it keeps tokens in a plain file and has no login.
- Keep Sandbox and Production credentials apart.

### 5.2 Webhook

`POST /webhooks/square`

1. Check the header `x-square-hmacsha256-signature` against the **raw** body and the exact webhook URL. Wrong: answer `401` and log it.
2. Ignore an `event_id` that was already handled. Square can send the same event more than once.
3. Save the event, answer `200` within 2 seconds, and do the rest in the background.
4. Get the full order with `GET /v2/orders/{order_id}`, because events do not contain the products.
5. Ignore an order version older than the stored one.

| Event | What to do |
|---|---|
| `payment.created`, `payment.updated` | Save the sale once its status is `COMPLETED` |
| `order.created`, `order.updated`, `order.fulfillment.updated` | Update the order |
| `refund.created`, `refund.updated` | Update the refunded amount. A full refund closes an unanswered session |
| `catalog.version.updated` | Load the items again |
| `oauth.authorization.revoked` | Stop all calls, mark as disconnected, tell the owner |

Show the status `connected` only after the first verified event.

### 5.3 Import and nightly check

- **First import:** the last 90 days of payments, orders and refunds. Turn webhooks on **before** it starts, so that no sale is missed.
- **Every night:** compare yesterday's sales with Square and add what is missing.
- When Square answers `429`, wait and try again later.

## 6. Where each field comes from in Square

Working examples of these calls are in the two `dev/squareSandbox.ts` files, one in each frontend repository. [SQUARE_RECEIPT_LOOKUP.md](SQUARE_RECEIPT_LOOKUP.md) explains the receipt search.

| Our data | Square call |
|---|---|
| Business name, merchant ID | `GET /v2/merchants/me` |
| Permissions | `POST /oauth2/token/status` → `scopes` |
| Locations | `GET /v2/locations` |
| Items and categories | `GET /v2/catalog/list?types=ITEM,CATEGORY` |
| Payments | `GET /v2/payments?location_id=…&begin_time=…` |
| Refunds | `GET /v2/refunds?location_id=…&begin_time=…` |
| Orders | `POST /v2/orders/batch-retrieve`, up to 100 at a time |

**Always send `location_id`** for payments and refunds. Without it, Square returns only the main location. Follow `cursor` to get every page.

| Sale field | Square field |
|---|---|
| `id`, `order_id`, `location_id`, `receipt_number` | The same names on the payment |
| `paid_at` | `payment.created_at` |
| `total` | `payment.total_money.amount` |
| `refunded_amount` | `payment.refunded_money.amount` |
| `tax_and_tip` | `order.total_tax_money` + `order.total_tip_money` |
| `discount` | `order.total_discount_money` |
| `source` | `payment.application_details.square_product` |
| `tender` | `payment.source_type` |
| `device` | `payment.device_details.device_name` |
| `fulfillment` | `order.fulfillments[0].type` |
| `items[].variation_id` | `line_items[].catalog_object_id` |
| `items[].total` | `line_items[].total_money` − `total_tax_money` |
| `items[].gift_card` | `line_items[].item_type` is `GIFT_CARD` |

| Receipt check field (3.2) | Square field |
|---|---|
| `items[].id` | `line_items[].uid` |
| `items[].note` | `variation_name` (not "Regular") and `modifiers[].name`, separated by commas |
| `items[].total_cents` | `line_items[].gross_sales_money` |

**Product reviews:** line `catalog_object_id` (variation) → Square item → `item_matches` → Rate + React product. A custom amount has no product.

## 7. What to store

A suggestion, not a fixed design.

| Table | Main fields |
|---|---|
| Connection | vendor, merchant ID, encrypted tokens, expiry, permissions, status |
| Location | vendor, Square location ID, Rate + React location, **store code (unique)** |
| Item and variation | vendor, Square IDs, name, category, price, matched product |
| Sale | vendor, payment ID (unique), order ID, location, receipt number, totals, paid at |
| Sale line | sale, line `uid`, variation ID, name, quantity, totals |
| Refund | sale, refund ID (unique), amount, reason, date |
| Session | token (hashed), sale or visit, store, device, created, expires |
| Review | session, sale, item, reaction, value, strength, driver, comment, verified, match, case handled |
| Wrong tries | device, store, count, paused until |
| Event | Square `event_id` (unique), type, received, result |
| Settings | vendor, version, rules, invite methods, case strength |

Add an index on **location + receipt number + paid at**. The receipt check uses it every time.

## 8. Later APIs

Not needed for the current screens. They are described in [SQUARE_MISSING_FEATURES.md](SQUARE_MISSING_FEATURES.md).

| API | For |
|---|---|
| `GET public/square/invites/{token}` | Single-use links for text, email, customer display and Square Online |
| `GET /vendor/square/events` | Real event log, sync health and alerts |
| `GET` and `PATCH /vendor/square/cases` | Case owner, notes, replies and re-measuring |
| More settings | Privacy mode, staff names, points, matching window, quiet hours |
| CSV upload | Backup when Square is not available |

## 9. Decide before building

1. **Several reviews per receipt:** the page lets one customer review the whole purchase and every product. The spec allows one reaction per link (p.11). It needs the client's yes, because it changes API 4 and when a receipt counts as `answered`.
2. **Several people on one receipt:** the spec lets each person answer from their own device, once per receipt number (p.11). If the client agrees, count `answered` per device and not per receipt.
3. **Review without a receipt:** not in the PDFs. Skip API 3 if the client says no.
4. **Reaction value:** who sets the value from −1 to +1 for each reaction, the admin or the vendor?
5. **Public web address:** which domain will the receipt QR use? It cannot change after receipts are printed.

## 10. Test checklist

- [ ] Two vendors connect two Square accounts and never see each other's data
- [ ] A receipt from store A does not open at store B
- [ ] Two payments with the same receipt number ask for the total
- [ ] Five wrong tries pause the device for 15 minutes, also after a page refresh
- [ ] A receipt works on day 9 and is expired on day 11
- [ ] A fully refunded sale answers `closed`
- [ ] The same `Idempotency-Key` twice saves one review
- [ ] A review of "Latte" counts for the matched product, also after a rename in Square
- [ ] The same webhook twice saves one sale, and a wrong signature gets `401`
- [ ] A split bill gives several sales with one `order_id`
- [ ] A review shows in the vendor panel within 10 seconds
- [ ] Two people saving settings at once: the second gets `409`
- [ ] No Square token appears in any response or log
