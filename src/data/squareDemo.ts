import type { SquareItem, SquareLocation, SquareSale } from "../api/square";

// Sample data for the Square receipt flow (/s/L014). Delete this file once
// src/api/square.ts calls the real API.

export const DEMO_LOCATIONS: Record<string, SquareLocation> = {
  L014: {
    code: "L014",
    business_name: "Harbor Coffee Co.",
    location_name: "Store 014",
    reactions: [
      { id: "love", label: "Love", feeling: "love", icon: "media/reactions/love.svg", color: "#FFE1E2" },
      { id: "fire", label: "Fire", feeling: "fired up", icon: "media/reactions/fire.svg", color: "#FFBF97" },
      { id: "good", label: "Good", feeling: "good", icon: "media/reactions/like.svg", color: "#E1EBFF" },
      { id: "meh", label: "Meh", feeling: "meh", icon: "media/reactions/surprised.svg", color: "#CAFFE4" },
      { id: "dislike", label: "Dislike", feeling: "dislike", icon: "media/reactions/sad.svg", color: "#E0FFA1" },
      { id: "frustrated", label: "Frustrated", feeling: "frustrated", icon: "media/reactions/angry.svg", color: "#F5DBFF" },
    ],
    // Food and drink preset.
    drivers: [
      "Food quality",
      "Wait time",
      "Staff friendliness",
      "Order accuracy",
      "Value for money",
      "Atmosphere",
      "Cleanliness",
      "Speed of checkout",
      "Other",
    ],
    item_drivers: [
      "Taste",
      "Freshness",
      "Temperature",
      "Portion size",
      "Presentation",
      "Order accuracy",
      "Value for money",
      "Other",
    ],
    visit_drivers: [
      "Staff friendliness",
      "Product choice",
      "Prices",
      "Wait time",
      "Atmosphere",
      "Cleanliness",
      "Other",
    ],
    visit_item_drivers: [
      "Price",
      "Appearance",
      "Availability",
      "Product information",
      "Tried it before",
      "Other",
    ],
    privacy_mode: "confidential",
    reward_points: 10,
  },
};

const product = (id: string, name: string, total_cents: number | null): SquareItem => ({
  id,
  name,
  note: null,
  quantity: 1,
  total_cents,
});

// What each store sells, for customers without a receipt.
export const DEMO_PRODUCTS: Record<string, SquareItem[]> = {
  L014: [
    product("latte", "Latte", 525),
    // Sold in several sizes, so there is no single price.
    product("cappuccino", "Cappuccino", null),
    product("coldbrew", "Cold brew", 460),
    product("turkey", "Turkey sandwich", 950),
    product("bagel", "Bagel", 350),
    product("salad", "Garden salad", 875),
  ],
};

export const DEMO_RECEIPTS: (Omit<SquareSale, "token"> & { number: string })[] = [
  {
    number: "CGP7",
    total_cents: 2189,
    items: [
      { id: "latte", name: "Latte", note: null, quantity: 1, total_cents: 525 },
      { id: "turkey", name: "Turkey sandwich", note: null, quantity: 1, total_cents: 950 },
      { id: "coldbrew", name: "Cold brew", note: "Oat milk", quantity: 1, total_cents: 535 },
    ],
    state: "open",
  },
  // Two payments share this number, so the total is asked as well.
  {
    number: "TWIN",
    total_cents: 1240,
    items: [
      { id: "cappuccino", name: "Cappuccino", note: "Large", quantity: 1, total_cents: 540 },
      { id: "bagel", name: "Bagel", note: "Cream cheese", quantity: 2, total_cents: 700 },
    ],
    state: "open",
  },
  {
    number: "TWIN",
    total_cents: 875,
    items: [{ id: "salad", name: "Garden salad", note: null, quantity: 1, total_cents: 875 }],
    state: "open",
  },
  { number: "USED", total_cents: 1510, items: [], state: "answered" },
  { number: "OLD1", total_cents: 990, items: [], state: "expired" },
  { number: "RFND", total_cents: 640, items: [], state: "closed" },
];
