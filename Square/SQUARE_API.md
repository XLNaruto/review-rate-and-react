# Square module: APIs to build

For the **backend developer**. These are the APIs the current Square screens need, in the review panel (customer) and the vendor panel. The screens are built and run on Square Sandbox and sample data until these APIs exist.

- **Paths and names are proposals.** If you change one, tell the frontend team. Fields marked **new** are not used by the frontend yet; we will add them when we connect the API.
- **Check what already exists first.** This file was written from the frontend code and the client's PDFs, without seeing the backend.
- **Your API's Swagger page** is at `https://api.dev.rateandreact.com/docs`. We have not compared this file with it. The vendor panel already uses `GET /vendor/locations` for the Rate + React locations, so no new API is needed for those.
- "Spec p.9" is the page number printed in `Rate_React_Square_POS_Complete_Spec.pdf`.

### Changed on 1 January 2027

| Section | Change |
|---|---|
| [4.1](#41-connect-and-disconnect), [5.1](#51-set-up-the-square-app) | The callback is now `GET /public/square/oauth/callback`. `connect` sets a cookie that the callback checks |
| [5.4](#54-webhook) | The webhook is now `POST /public/square/webhook` |
| [3.3](#33-removed-review-without-a-receipt) | API 3 is removed, and so are `visit_drivers` and `visit_item_drivers` in API 1 |
| [3.2](#32-check-a-receipt-number), [3.4](#34-save-a-review) | One review for the whole purchase and one per product **per receipt**, on any device. **New field to add:** `session.reviewed` |

### Changed on 30 December 2026

There were still 15 APIs, and no request or response field changed. These parts are new or different:

| Section | Change |
|---|---|
| [3.2](#32-check-a-receipt-number) | One quick search in Square when a receipt is not in our database yet |
| [4.1](#41-connect-and-disconnect) | Exact steps for connect, callback and disconnect. Access removed inside Square now gives `expired`, not "disconnected" |
| [4.2](#42-get-the-account) | One code and one link for **each location**, and how the link gets onto the receipt |
| [5.1](#51-set-up-the-square-app) | New: the Square app, and which values are shared and which belong to one vendor |
| [5.3](#53-tokens) | New: how to get, renew and cancel tokens. The Square flow is now tested in Sandbox |
| [9](#9-decide-before-building) | Three new questions: PKCE, one Square account at two vendors, who owns the Square app |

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
| 3 | [Removed](#33-removed-review-without-a-receipt) | – | – |
| 4 | [`POST public/square/reviews`](#34-save-a-review) | Send button | 3 |
| 5 | [`GET /vendor/square/connection`](#41-connect-and-disconnect) | Every Square tab, API & Integration page | 1 |
| 6 | [`POST /vendor/square/connect`](#41-connect-and-disconnect) | Connect, Re-authorize | 1 |
| 7 | [`GET /public/square/oauth/callback`](#41-connect-and-disconnect) | Square sends the vendor back here | 1 |
| 8 | [`DELETE /vendor/square/connection`](#41-connect-and-disconnect) | Disconnect button | 1 |
| 9 | [`GET /vendor/square/account`](#42-get-the-account) | Connection, Locations, Invites | 1 |
| 10 | [`GET /vendor/square/items`](#43-get-the-items) | Products, Campaign rules, Insights | 1 |
| 11 | [`GET /vendor/square/sales`](#44-get-the-sales) | Overview, Insights, Cases, Activity | 1 |
| 12 | [`GET` and `PATCH /vendor/square/settings`](#45-get-and-save-the-settings) | Locations, Products, Invites, Rules, Cases | 2 |
| 13 | [`GET /vendor/square/answers`](#46-get-the-answers) | Insights, Cases | 4 |
| 14 | [`PATCH /vendor/square/answers/{id}`](#47-mark-a-case-as-handled) | "Mark as handled" | 4 |
| 15 | [`POST /public/square/webhook`](#54-webhook) | Square itself | 1 |

**Steps, in build order**

1. Connect Square and store its sales
2. Save the vendor's settings and create store codes
3. Receipt review: the basic flow then works from receipt to saved review
4. Show the reviews to the vendor

## 2. Common rules

| Topic | Rule |
|---|---|
| Review panel calls | Public, no login. Header `x-authorization: <app token>`, like the other `public/…` APIs |
| Vendor panel calls | The signed-in vendor. Take the vendor from the session, never from the request. The only exception is the Square callback, see [4.1](#41-connect-and-disconnect) |
| Format | JSON, `snake_case` |
| Success | The object itself, or `{ "data": … }` |
| Error | `{ "error": "CODE", "message": "Text", "details": {} }`. The frontend reads `error`, so keep the codes stable |
| Money | Whole number in the currency's smallest unit: `2189` is $21.89, and in JPY it is ¥2189 |
| Time | ISO 8601 with offset, for example `2026-12-29T09:20:00Z` |
| Too many calls | `429` with a `Retry-After` header |

**Never:**
- write to Square. The whole integration is read-only (Spec p.3)
- send a Square token or the application secret to a browser, a log or an error message
- store card numbers
- put Square's payment or order IDs in a public link or a public response

## 3. Review panel APIs

```
Scan QR (receipt or kiosk) → /s/L014
  → 1. Get the store
  → 2. Check the receipt number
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
| `privacy_mode` | `anonymous`, `confidential` (default) or `identifiable` |
| `reward_points` | `null` when rewards are off (default) |

The vendor panel has no setting yet for `item_drivers`. Until it does, return a default list for the vendor's industry.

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
   **Exception:** a customer can scan before the webhook arrives. When nothing is found, look once in Square at this location's payments of the last 15 minutes, and save what is new. Limit this per store, so that wrong numbers cannot use up our Square calls.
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
    ],
    "reviewed": [null, "line-1"]
  }
}
```

- `reviewed`: **new.** What already has a review on this receipt, from any device: `items[].id` values, and `null` for the whole purchase. `[]` when there is none. The page shows these as "Reviewed". Without this field, a second customer would answer every question and only then get `409`.
- `token`: random and hard to guess. The backend keeps which payment it belongs to.
- `items[].id`: the line on the order. The backend must also remember the line's Square product, so that the review counts for the right product.
- `items[].total_cents`: price of the whole line before discount and tax, as printed on the receipt.
- `answered` means there is nothing left to review: the whole purchase and every product already have a review, from any device.
- A pause must survive a page refresh. Also limit calls per IP address, because a customer can clear the `device_id`.

### 3.3 Removed: review without a receipt

The client decided against it, so **API 3 is not built**. The button is gone from the review panel. The other APIs keep their numbers.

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
| `item_id` | `null` for the whole purchase, otherwise an `items[].id` of this session |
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
| `409 SQUARE_ALREADY_ANSWERED` | The whole purchase or this product already has a review on this receipt, from **any** device |
| `410 SQUARE_LINK_EXPIRED` | More than 10 days after payment |
| `410 SQUARE_LINK_CLOSED` | Refunded or voided in the meantime |

- The same `Idempotency-Key` again must return the first result and save nothing. A double tap or a retry then gives one review.
- Opening the page or a link must never save a review.
- **One receipt takes one review for the whole purchase and one for each product**, whichever device sends it. Make this unique in the database on payment + item, and treat an `item_id` of `null` as a value too. Two phones can send at the same moment.
- `verified` is always `true` here, because every session comes from a receipt.
- Save the reaction's label and value with the review, so later changes to the library do not change old reviews.

## 4. Vendor panel APIs

Reading needs the permission `integration:view`, changing needs `integration:edit`. The panel shows **Connect** to users with `integration:add` and **Disconnect** to users with `integration:delete`.

Only an **Owner or Admin** may connect or disconnect (Spec p.5). The panel cannot check this, so **the backend must**. Answer `403` to everyone else.

Every vendor API except the connection ones in 4.1 answers `409 SQUARE_NOT_CONNECTED` when the status is `not_connected`. With `pending` and `expired`, keep answering from our database, so the vendor still sees earlier sales.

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
| `expired` | The token can no longer be renewed, or the vendor removed our access inside Square. The vendor must reconnect |

`permissions` are the ones Square really gave, which can differ from the ones we asked for.

A Square outage or a network error is **not** `expired`. Keep the last status and try again later.

**`POST /vendor/square/connect`** starts the approval, also to re-authorize or to change permissions. Same pattern as `/vendor/connected-apps/{app}/connect`.

```json
{ "permissions": ["MERCHANT_PROFILE_READ", "PAYMENTS_READ", "ORDERS_READ", "ITEMS_READ", "LOYALTY_READ"] }
```

Accept only the read permissions in [5.2](#52-permissions-to-ask-for), otherwise answer `400 VALIDATION_ERROR`. The answer is the address of Square's approval page:

```json
{ "auth_url": "https://connect.squareup.com/oauth2/authorize?client_id=…&scope=…&state=…&redirect_uri=…&session=false" }
```

| Parameter | Value |
|---|---|
| `client_id` | `SQUARE_APPLICATION_ID` |
| `scope` | The permissions, separated by spaces (URL-encoded) |
| `state` | A new random value. Save it with the vendor, the user and an expiry of about 1 hour |
| `redirect_uri` | `SQUARE_REDIRECT_URL`, exactly as saved in Square |
| `session` | `false` in Production, so that the vendor always signs in and cannot connect the wrong account by mistake. **Leave it out in Sandbox**, which does not support it |

**`GET /public/square/oauth/callback?code=…&state=…`** is opened by Square in the vendor's browser. It has no login header, so the vendor comes from the saved `state`.

1. Check `state`: known, not expired and not used before. Then delete it.
2. Check that this is the browser that started. Otherwise someone could send their own approval link to another store owner and get that store's data. `connect` sets a random `HttpOnly`, `Secure`, `SameSite=Lax` cookie, and the callback compares it. The panel sends `connect` with `withCredentials: true`; see the cookie rules below.
3. `error=access_denied` means that the vendor clicked Deny: the result is `cancelled`. Any other error, or no `code`, is `failed`.
4. Exchange `code` for tokens ([5.3](#53-tokens)). It works once and only for 5 minutes.
5. Save the encrypted tokens, the merchant ID and the permissions Square really gave.
6. Set the status to `pending` and start the first import. A re-authorization of the same account stays `connected`.
7. Send the browser to `{VENDOR_PANEL_URL}/api-integration/square?tab=connection&connect=success`, or `cancelled` or `failed`.

**Cookie rules**

- Because of `withCredentials`, `connect` must answer with `Access-Control-Allow-Credentials: true` and the panel's **exact** origin in `Access-Control-Allow-Origin`. With `*`, the browser blocks the answer. The preflight (`OPTIONS`) needs the same headers.
- `connect` and the callback must be on the **same host**, and the cookie's `Path` must cover `/public/square/oauth/callback`. If they are on different hosts, set the cookie's `Domain` to the parent domain they share.
- The panel and the API must share a parent domain, such as `rateandreact.com`. From a panel on `localhost`, a deployed API cannot set this cookie, and through the Vite proxy it is saved for `localhost` and not for the API. Test the connect flow on the deployed dev panel, or with the API on `localhost` too.

**Also**

- When a re-authorization is cancelled or fails, keep the old connection.
- When the vendor chose a **different** Square account, cancel the access to the old one. Locations and items of the old account no longer match.

**`DELETE /vendor/square/connection`** with `{ "keep_orders": true }`:

1. Cancel the access in Square ([5.3](#53-tokens)). If Square cannot be reached, answer `502` and keep the connection, so that the vendor can try again. If the access was already gone, continue.
2. Delete the tokens, stop all calls and answer `204`.
3. With `keep_orders: false`, also delete the imported orders and their links to reviews within 30 days (Spec p.24).

Always keep the reviews, the store codes and the settings.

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
    },
    {
      "id": "OTHER_SQUARE_LOCATION_ID",
      "name": "Store 015",
      "address": "5 Harbor Street, Boston, MA",
      "timezone": "America/New_York",
      "currency": "USD",
      "active": true,
      "store_code": "L015",
      "review_url": "https://example.com/s/L015",
      "kiosk_url": "https://example.com/kiosk/L015"
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `store_code` | **New.** Our own code. `null` until the location is matched |
| `review_url` | **New.** For the receipt QR: `{REVIEW_SITE_URL}/s/{store_code}`. `https`, at most 255 characters, which is Square's limit. `null` without a code |
| `kiosk_url` | **New.** The full-screen QR page for a kiosk: `{REVIEW_SITE_URL}/kiosk/{store_code}`. `null` without a code |

**Store codes**

- **Every location has its own code**, also when one vendor has many locations. The code alone tells us the vendor and the location.
- **A code must be unique across all vendors and never change**, because it is printed on receipts. Keep it when the vendor changes the match or reconnects, and never give it to another location.
- The backend creates it the first time a location is matched ([4.5](#45-get-and-save-the-settings)). `L014` is an example. Square does not know this code.
- Until this API exists, the vendor panel shows the test link `L014` for every location.

**How the link gets onto the receipt**

1. The vendor copies each location's `review_url` from our panel.
2. In Square, they open the Receipts settings, choose the **same location**, turn on "Show QR code and link on receipt" and paste the link with a caption of at most 50 characters.
3. Square creates the QR and prints it. We send no image.

We know of no Square API for this setting, so the vendor does it by hand, once per location. The setting needs an account with payments activated ([Square's guide](https://squareup.com/help/us/en/article/5424-customize-digital-receipts-and-invoices)).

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

Matching a location for the first time creates its `store_code`. When several locations are matched in one call, each gets its own. Record who changed what in the activity log.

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
- The frontend calculates the scores: `EXI Pulse = 50 + 50 × average(value × strength ÷ 5)`. It hides groups with fewer than 10 answers.

### 4.7 Mark a case as handled

`PATCH /vendor/square/answers/{id}` with `{ "case_handled": true }`, or `false` to reopen it. Answer `200` with the answer.

A case is an answer with a negative `value` and a `strength` of at least `case_strength`. No separate table is needed for the current screen.

## 5. Square connection and webhooks

### 5.1 Set up the Square app

Rate + React needs **one** Square app, made in the [Square Developer Console](https://developer.squareup.com/apps). All vendors connect through it. The vendor never sees or enters any of these values.

| Value | Belongs to | Where to keep it |
|---|---|---|
| Application ID and secret | Our app, the same for all vendors | Server secrets |
| Webhook signature key | Our app's webhook, the same for all vendors | Server secrets |
| Access token and refresh token | **One vendor** | Database, encrypted |
| Merchant ID | **One vendor** | Database |
| Location IDs | **One store.** Read them with the token, nobody types them | Database |

Server settings (names are proposals):

| Name | Example |
|---|---|
| `SQUARE_ENVIRONMENT` | `sandbox` or `production` |
| `SQUARE_APPLICATION_ID`, `SQUARE_APPLICATION_SECRET` | From the app's OAuth page. Sandbox and Production have different pairs |
| `SQUARE_REDIRECT_URL` | `https://YOUR-API-DOMAIN/public/square/oauth/callback` |
| `SQUARE_WEBHOOK_SIGNATURE_KEY` | From the app's webhook page |
| `REVIEW_SITE_URL` | The review panel's address, used in the receipt links |
| `VENDOR_PANEL_URL` | Where the callback sends the vendor |

| | Sandbox | Production |
|---|---|---|
| Square address | `https://connect.squareupsandbox.com` | `https://connect.squareup.com` |
| Redirect URL | `http://localhost` is allowed | `https` only |
| Vendor not signed in to Square | **Blank page.** First open the test account's dashboard from the Developer Console | Square shows its login page |

- Save the Redirect URL on the app's OAuth page, separately for Sandbox and Production. It must match exactly.
- Make one webhook for the whole app, separately for Sandbox and Production, with the URL `https://YOUR-API-DOMAIN/public/square/webhook` and the events in [5.4](#54-webhook). Square shows its signature key after you save it. Each one has its own key.
- There is no fixed `SQUARE_ACCESS_TOKEN` or `SQUARE_LOCATION_ID` on the server. Those were only for our first local tests.

### 5.2 Permissions to ask for

| Permission | When |
|---|---|
| `MERCHANT_PROFILE_READ`, `PAYMENTS_READ`, `ORDERS_READ`, `ITEMS_READ` | Always |
| `LOYALTY_READ`, `INVENTORY_READ` | Recommended |
| `CUSTOMERS_READ` | Only when text or email invites are on |
| `EMPLOYEES_READ`, `DEVICES_READ` | Optional |

Never ask for a permission that ends in `_WRITE`.

### 5.3 Tokens

| Step | Square call |
|---|---|
| Get tokens | `POST /oauth2/token` with `client_id`, `client_secret`, `grant_type: "authorization_code"`, `code`, `redirect_uri` → `access_token`, `refresh_token`, `expires_at`, `merchant_id` |
| Read what was allowed | `POST /oauth2/token/status` with `Authorization: Bearer <access token>` → `scopes` |
| Renew | `POST /oauth2/token` with `client_id`, `client_secret`, `grant_type: "refresh_token"`, `refresh_token` |
| Cancel | `POST /oauth2/revoke` with `Authorization: Client <application secret>` and `client_id`, `merchant_id`. This cancels **all** our tokens for that Square account |

- An access token lives 30 days. Renew it with a daily job when it is **7 days old**, as Square advises.
- With a client secret, the refresh token does not expire and can be used again. With PKCE, it works once and expires after 90 days, so the new one must be saved every time.
- When Square refuses a token (`401`), renew it once and try again. When Square refuses the renewal too, set the status to `expired` and tell the owner.
- Encrypt tokens at rest (for example with AWS KMS) and never log them.

**Working example:** `dev/squareConnection.ts` in the vendor repo does all of this for Sandbox, with tests in `src/apis/square/__tests__/connection.test.ts`. It is for local testing only, and differs from the backend in three ways: it keeps tokens in a plain file, it has no login, and it shows `connected` without waiting for a webhook.

### 5.4 Webhook

`POST /public/square/webhook`

1. Check the header `x-square-hmacsha256-signature` against the **raw** body and the exact webhook URL. Wrong: answer `401` and log it.
2. Find the vendor by the event's `merchant_id`. All vendors' events arrive at this one address.
3. Ignore an `event_id` that was already handled. Square can send the same event more than once.
4. Save the event, answer `200` within 2 seconds, and do the rest in the background.
5. Get the full order with `GET /v2/orders/{order_id}`, because events do not contain the products.
6. Ignore an order version older than the stored one.

| Event | What to do |
|---|---|
| `payment.created`, `payment.updated` | Save the sale once its status is `COMPLETED` |
| `order.created`, `order.updated`, `order.fulfillment.updated` | Update the order |
| `refund.created`, `refund.updated` | Update the refunded amount. A full refund closes an unanswered session |
| `catalog.version.updated` | Load the items again |
| `oauth.authorization.revoked` | Stop all calls, set the status to `expired`, tell the owner. It also arrives after our own Disconnect: ignore it when there is no connection |

Show the status `connected` only after the first verified event.

### 5.5 Import and nightly check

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
| Orders | `POST /v2/orders/batch-retrieve`, up to 100 at a time, or `GET /v2/orders/{order_id}` for one |

An order or payment has only the `location_id`. The location's name and address come from `GET /v2/locations`.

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
| Connection | vendor (unique), merchant ID, encrypted access and refresh token, expiry, last renewed, permissions, status, connected at, connected by |
| Connect request | `state` (unique), vendor, user, expires |
| Location | vendor, Square location ID, Rate + React location, **store code (unique)** |
| Item and variation | vendor, Square IDs, name, category, price, matched product |
| Sale | vendor, payment ID (unique), order ID, location, receipt number, totals, paid at |
| Sale line | sale, line `uid`, variation ID, name, quantity, totals |
| Refund | sale, refund ID (unique), amount, reason, date |
| Session | token (hashed), sale, store, device, created, expires |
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

1. **Several reviews per receipt – decided:** yes, one for the whole purchase and one for each product.
2. **Several people on one receipt – decided:** the limit in 1 is per receipt, not per device. This replaces the spec's rule of one answer per device (p.11).
3. **Review without a receipt – decided:** no. API 3 is not built.
4. **Reaction value:** who sets the value from −1 to +1 for each reaction, the admin or the vendor?
5. **Public web address:** which domain will the receipt QR use? It cannot change after receipts are printed. `https://review.dev.rateandreact.com` is only for development. The page `/s/{code}` must be online at the chosen address before any receipt is printed.
6. **PKCE:** the spec asks for it (p.5). Square advises the client-secret flow for apps with a secure server, which is our case, and its refresh token is easier to keep. We suggest client secret plus `state`. Ask the client to agree.
7. **One Square account at two vendors:** cancelling access works for the whole Square account, so a disconnect by one vendor would also cut off the other. We suggest that one Square account can belong to only one vendor, and that a second one gets `connect=failed`. Do not cancel the access in that case, because it would cut off the first vendor.
8. **Who owns the Square app:** we suggest the client's company account, not a developer's own. Tokens from one app do not work with another app, so moving later means that every vendor connects again.

## 10. Test checklist

- [ ] Two vendors connect two Square accounts and never see each other's data
- [ ] A used, expired or unknown `state` fails, and so does a callback opened in another browser
- [ ] Clicking Deny gives `cancelled`, and an earlier connection still works
- [ ] A token is renewed after 7 days without the vendor doing anything
- [ ] Removing our access inside Square shows `expired`. A Square outage does not
- [ ] Disconnect cancels the token in Square, and the old token no longer works
- [ ] A user who is not Owner or Admin gets `403` on connect and disconnect
- [ ] One vendor with three locations gets three codes and three links
- [ ] Changing a match or reconnecting keeps the same store code
- [ ] A receipt scanned seconds after payment is found
- [ ] A receipt from store A does not open at store B
- [ ] Two payments with the same receipt number ask for the total
- [ ] Five wrong tries pause the device for 15 minutes, also after a page refresh
- [ ] A receipt works on day 9 and is expired on day 11
- [ ] A fully refunded sale answers `closed`
- [ ] A product reviewed on one phone shows as "Reviewed" on a second phone with the same receipt
- [ ] Two phones that send the same product at the same moment save one review, and the other gets `409`
- [ ] The same `Idempotency-Key` twice saves one review
- [ ] A review of "Latte" counts for the matched product, also after a rename in Square
- [ ] The same webhook twice saves one sale, and a wrong signature gets `401`
- [ ] A split bill gives several sales with one `order_id`
- [ ] A review shows in the vendor panel within 10 seconds
- [ ] Two people saving settings at once: the second gets `409`
- [ ] No Square token or application secret appears in any response or log
