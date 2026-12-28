const DEVICE_CODE_KEY = "device_code";
// Length the API accepts; anything else is a 400.
const MIN_LENGTH = 16;
const MAX_LENGTH = 100;

// crypto.randomUUID is missing on older browsers and on plain-http pages, so
// fall back to 128 random bits as hex.
const randomCode = (): string =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");

// Random code kept in this browser and sent with every review, so the same
// person is counted once for the business badges. Purely random: never derive
// it from the customer's or the device's details. Undefined when storage is
// blocked; the review is then sent without it.
export const getDeviceCode = (): string | undefined => {
  try {
    const saved = window.localStorage.getItem(DEVICE_CODE_KEY);
    if (saved && saved.length >= MIN_LENGTH && saved.length <= MAX_LENGTH)
      return saved;
    const code = randomCode();
    window.localStorage.setItem(DEVICE_CODE_KEY, code);
    return code;
  } catch {
    return undefined;
  }
};
