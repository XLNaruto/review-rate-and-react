# Square: get product details from a receipt code

How to turn the receipt code a customer types (for example `CGP7`) into the list of products they bought.

**Square has no API that searches by receipt number.** Find the payment first; the payment gives the order, and the order holds the products.

```
receipt code → payment → order_id → order → product list
```

## 1. Before you start

| Item | Value |
|---|---|
| Sandbox URL | `https://connect.squareupsandbox.com` |
| Production URL | `https://connect.squareup.com` |
| Header on every call | `Authorization: Bearer <ACCESS_TOKEN>` |
| Permissions | `PAYMENTS_READ` and `ORDERS_READ` |

Call Square only from the backend. The access token must never be in the React app, in git or in a chat.

The receipt QR contains our own store code (for example `L014`), not Square's `location_id`. The backend must keep a table that links the two.

## 2. Find the payment

```http
GET /v2/payments?location_id=<LOCATION_ID>&begin_time=2026-12-18T00:00:00Z
```

Set `begin_time` to 10 days ago, because a receipt can be reviewed for 10 days after payment.

| Parameter | Notes |
|---|---|
| `location_id` | Always send it. Without it, Square only checks the main store |
| `begin_time`, `end_time` | Filter on when the payment was created |
| `total` | Optional. Exact total in cents, for example `2189` for $21.89 |
| `limit` | 100 per page, which is also the maximum |
| `cursor` | Send the `cursor` from the last response to get the next page |

Find the payment in the response with the matching `receipt_number`:

```json
{
  "payments": [
    {
      "id": "PAYMENT_ID",
      "status": "COMPLETED",
      "receipt_number": "CGP7",
      "order_id": "ORDER_ID",
      "total_money": { "amount": 2189, "currency": "USD" }
    }
  ]
}
```

**Receipt numbers can repeat.** They have at most 4 characters, and Square does not say they are unique. If two payments match, ask the customer for the total.

## 3. Get the products

```http
GET /v2/orders/<ORDER_ID>
```

For several orders, use `POST /v2/orders/batch-retrieve` (up to 100 per call).

The products are in `order.line_items`:

| Our field | Square field | Notes |
|---|---|---|
| `id` | `uid` | Id of this line in the order |
| `name` | `name` | Can be missing for a custom amount, so have a fallback |
| `note` | `variation_name` + `modifiers[].name` | For example "Large, Oat milk" |
| `quantity` | `quantity` | Square sends text (`"1"`). Convert it to a number |
| `total_cents` | `gross_sales_money.amount` | Price before discount and tax |
| Not sent to the page | `catalog_object_id` | Save it to link the line to a product in Rate + React |

`total_money` on a line is the price **after** discount and tax, so it may not match the price printed beside the product.

## 4. How the real project should work

Searching Square each time a customer types a code is slow for a busy store. Save each sale when it happens, then search our own database.

1. Square sends a `payment.created` or `payment.updated` webhook.
2. The backend checks the webhook signature.
3. When the payment is `COMPLETED`, the backend gets the order from Square.
4. The backend saves the receipt number, store, total, payment time and products.
5. When a customer enters a code, the backend searches only our database.

Square can send the same webhook more than once, so use the payment id to avoid saving a sale twice. Use the calls in sections 2 and 3 to import older sales and to recover missed webhooks.

## 5. API our backend needs to provide

This is a **proposal**. The Square spec does not define this endpoint, so frontend and backend must agree on it.

```http
POST /v1/receipt/verify
```

```json
{ "location": "L014", "receipt_number": "CGP7", "total_cents": null }
```

Send `total_cents` only after the backend answers `need_total`.

**Success:**

```json
{
  "status": "ok",
  "session": {
    "token": "SINGLE_RECEIPT_TOKEN",
    "total_cents": 2189,
    "items": [
      { "id": "LINE_UID_1", "name": "Latte", "note": null, "quantity": 1, "total_cents": 525 },
      { "id": "LINE_UID_2", "name": "Turkey sandwich", "note": null, "quantity": 1, "total_cents": 950 },
      { "id": "LINE_UID_3", "name": "Cold brew", "note": "Oat milk", "quantity": 1, "total_cents": 535 }
    ]
  }
}
```

**Other answers:**

| `status` | When | Extra field |
|---|---|---|
| `not_found` | No sale matches at this store | `tries_left` |
| `need_total` | Two or more sales have this number | None |
| `paused` | 5 wrong tries on one device; wait 15 minutes | `retry_at` (time in milliseconds) |
| `answered` | Everything on the receipt is already reviewed | None |
| `expired` | More than 10 days after payment | None |
| `closed` | Fully refunded or voided | None |

On the frontend, these types are in `src/api/square.ts` and `src/api/squareTypes.ts`. `verifyReceipt` uses Sandbox or dummy data today (section 6). It must also be changed to send the store code.

### Customers without a receipt

A customer who bought nothing can tap **Review without a receipt**. They can review their visit or any product the store sells. This endpoint is also a **proposal**:

```http
POST /v1/visit/start
```

```json
{ "location": "L014" }
```

It returns the same `session` as above, with `total_cents` set to `null` and the store's products in `items`. A product's `total_cents` is `null` when it has several prices.

| Rule | Reason |
|---|---|
| Save these reviews with `verified_purchase: false` | The spec keeps a reaction without a matching sale as unverified |
| Give no points | Otherwise anyone with the link could collect points |
| Limit reviews per device and per IP | There is no receipt to stop repeats |
| Let reports include or exclude them | Verified results stay clean |

The products come from `GET /v2/catalog/list?types=ITEM`, which needs the extra permission `ITEMS_READ`. The backend should save a copy and leave out products that the store doesn't sell.

## 6. Test in Sandbox

### Quick way: with our page

1. Add the Sandbox token to `.env.development`. Do not add `VITE_` to the name, because that would put the token in the browser:

   ```
   SQUARE_ACCESS_TOKEN=<SANDBOX_ACCESS_TOKEN>
   ```

2. Restart `npm run dev`.
3. Run `npm run square:test-sale`. It creates a paid order and prints the receipt number.
4. Open `/s/L014` and enter that receipt number.

**Review without a receipt** lists the products in your Sandbox item library. The test sale uses up to three products from that library. If the library is empty, it first adds three sample products (Latte, Turkey sandwich and Cold brew).

`SQUARE_LOCATION_ID` is optional. Without it, the main Sandbox store is used. Without a token, the page uses dummy data.

This works only in `npm run dev`, through `dev/squareSandbox.ts`. It is for testing and does not replace the backend. Reviews are not saved.

### By hand: with the API Explorer

A new Sandbox account has no sales, so create one first. Use the [API Explorer](https://developer.squareup.com/explorer/square) with **Sandbox** selected.

**1. Get the location id:** `GET /v2/locations`

**2. Create an order:** `POST /v2/orders`

```json
{
  "idempotency_key": "order-001",
  "order": {
    "location_id": "<LOCATION_ID>",
    "line_items": [
      { "name": "Latte", "quantity": "1", "base_price_money": { "amount": 525, "currency": "USD" } },
      { "name": "Turkey sandwich", "quantity": "1", "base_price_money": { "amount": 950, "currency": "USD" } }
    ]
  }
}
```

**3. Pay for it:** `POST /v2/payments`

```json
{
  "idempotency_key": "payment-001",
  "source_id": "cnon:card-nonce-ok",
  "order_id": "<ORDER_ID>",
  "location_id": "<LOCATION_ID>",
  "amount_money": { "amount": 1475, "currency": "USD" }
}
```

The amount must equal the order total. `cnon:card-nonce-ok` is Square's test card. Use a new `idempotency_key` for each new order or payment.

**4. Look it up:** copy the `receipt_number`, then follow sections 2 and 3. You should get the Latte and the Turkey sandwich.

### Checklist

- [ ] A correct code returns the right products
- [ ] A code from another store is not found
- [ ] Two sales with the same code ask for the total
- [ ] A sale older than 10 days shows as expired
- [ ] A full refund closes the receipt
- [ ] A product with quantity 2 or more shows the right quantity and price
- [ ] A custom amount without a name still displays
- [ ] A review without a receipt is saved as unverified and gives no points
- [ ] The same webhook sent twice saves one sale

## 7. Confirm with the client

- **Several reviews per receipt:** the Square spec allows one reaction per receipt. The current design allows one for the whole purchase and one for each product.
- **Reviews without a receipt:** the spec asks for a receipt number on this page. Is the client happy to accept unverified reviews here?
- **Points:** given once per receipt, or once per review?

## Square docs

- [List payments](https://developer.squareup.com/reference/square/payments-api/list-payments)
- [Payment object](https://developer.squareup.com/reference/square/objects/Payment)
- [Retrieve order](https://developer.squareup.com/reference/square/orders-api/retrieve-order)
- [Order line item](https://developer.squareup.com/reference/square/objects/OrderLineItem)
- [Batch retrieve orders](https://developer.squareup.com/reference/square/orders-api/batch-retrieve-orders)
