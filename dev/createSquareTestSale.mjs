// npm run square:test-sale
// Creates a paid order in the Square SANDBOX account and prints its receipt
// number. No real money is used.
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

const line = (name, amount, extra = {}) => ({
  name,
  quantity: "1",
  base_price_money: { amount, currency },
  ...extra,
});

let currency = "USD";
try {
  const { location } = await square("GET", `/v2/locations/${process.env.SQUARE_LOCATION_ID || "main"}`);
  currency = location.currency;
  const { order } = await square("POST", "/v2/orders", {
    idempotency_key: randomUUID(),
    order: {
      location_id: location.id,
      line_items: [
        line("Latte", 525),
        line("Turkey sandwich", 950),
        line("Cold brew", 460, {
          modifiers: [{ name: "Oat milk", base_price_money: { amount: 75, currency } }],
        }),
      ],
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
