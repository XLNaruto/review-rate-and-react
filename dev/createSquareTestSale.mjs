// npm run square:test-sale
// Creates a paid order in the Square SANDBOX account and prints its receipt
// number. No real money is used. The order uses products from the Sandbox item
// library; if the library is empty, sample products are added to it first.
import { randomUUID } from "node:crypto";

const token = process.env.SQUARE_ACCESS_TOKEN;
if (!token) {
  console.error("Add SQUARE_ACCESS_TOKEN (Sandbox) to .env.development first.");
  process.exit(1);
}

const square = async (method, path, body) => {
  const res = await fetch(`https://connect.squareupsandbox.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${path}: ${data.errors?.[0]?.code} ${data.errors?.[0]?.detail}`);
  return data;
};

const SAMPLE_PRODUCTS = [
  ["Latte", 525],
  ["Turkey sandwich", 950],
  ["Cold brew", 535],
];
const MAX_LINES = 3;

const listProducts = async () => {
  const items = [];
  let cursor;
  do {
    const query = new URLSearchParams({ types: "ITEM" });
    if (cursor) query.set("cursor", cursor);
    const page = await square("GET", `/v2/catalog/list?${query}`);
    items.push(...(page.objects ?? []));
    cursor = page.cursor;
  } while (cursor);
  return items.filter((i) => !i.is_deleted && !i.item_data?.is_archived);
};

const addSampleProducts = async () => {
  const { objects } = await square("POST", "/v2/catalog/batch-upsert", {
    idempotency_key: randomUUID(),
    batches: [
      {
        objects: SAMPLE_PRODUCTS.map(([name, amount], i) => ({
          type: "ITEM",
          id: `#item-${i}`,
          present_at_all_locations: true,
          item_data: {
            name,
            variations: [
              {
                type: "ITEM_VARIATION",
                id: `#variation-${i}`,
                present_at_all_locations: true,
                item_variation_data: {
                  name: "Regular",
                  pricing_type: "FIXED_PRICING",
                  price_money: { amount, currency },
                },
              },
            ],
          },
        })),
      },
    ],
  });
  console.log(`Added to the item library: ${SAMPLE_PRODUCTS.map(([name]) => name).join(", ")}`);
  return objects;
};

const soldAt = (object, locationId) =>
  object.present_at_all_locations === false
    ? !!object.present_at_location_ids?.includes(locationId)
    : !object.absent_at_location_ids?.includes(locationId);

// The first size of a product that this store sells at a fixed price.
const sellableVariation = (item, locationId) =>
  soldAt(item, locationId)
    ? item.item_data?.variations?.find((v) => {
        const price = v.item_variation_data?.price_money;
        return soldAt(v, locationId) && price?.amount > 0 && price.currency === currency;
      })
    : undefined;

let currency = "USD";
try {
  const { location } = await square("GET", `/v2/locations/${process.env.SQUARE_LOCATION_ID || "main"}`);
  currency = location.currency;

  let products = await listProducts();
  if (products.length === 0) products = await addSampleProducts();
  const variations = products
    .map((item) => sellableVariation(item, location.id))
    .filter(Boolean)
    .slice(0, MAX_LINES);
  if (variations.length === 0) {
    throw new Error("No product in the item library has a fixed price at this store.");
  }

  const { order } = await square("POST", "/v2/orders", {
    idempotency_key: randomUUID(),
    order: {
      location_id: location.id,
      line_items: variations.map((v) => ({ catalog_object_id: v.id, quantity: "1" })),
    },
  });
  const { payment } = await square("POST", "/v2/payments", {
    idempotency_key: randomUUID(),
    source_id: "cnon:card-nonce-ok",
    location_id: location.id,
    order_id: order.id,
    amount_money: order.total_money,
  });
  console.log(`Receipt number: ${payment.receipt_number}`);
  console.log(`Total: ${(payment.total_money.amount / 100).toFixed(2)} ${currency}`);
} catch (e) {
  console.error("Square error:", e.message);
  process.exit(1);
}
