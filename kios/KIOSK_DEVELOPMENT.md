# Kiosk Module: Review Page (review-rate-and-react)

This repo is the **customer-facing kiosk**. A tablet that runs the review page in kiosk mode shows the screens a customer or employee taps through. Setup happens in the vendor panel (`app-rate-and-react`) and platform control in the super admin panel (`Rate-React`). Neither is covered here.

Source material in this folder:
- `Rate + React Kiosk Prototype (Copy).html`: clickable prototype. The kiosk preview on the right is the reference for every screen in this repo.
- `Voltava - Rate + React Kiosk Mockups 2 (1).pdf`: screens 1–8 are the kiosk.
- `Rate_React_Kiosk_and_Vendor_Setup (1).pdf`: pages 2–4 show the customer path.

---

## 1. What this panel must do

| Screen | Behavior |
|---|---|
| **Pairing (first launch)** | Show a "Set up this kiosk" screen with a 6-digit code entry. On success, store the device token and never show this screen again unless the device is unpaired. |
| **Welcome / idle** | Resting screen with business logo, name, kiosk name, welcome headline and line, and a "Tap to begin" or "Start" button. It looks like the QR review page: black header, logo, black Start button. Tapping anywhere on it (including the reactions) starts. |
| **Decision: what is live now?** | 0 live items: "No question right now" plus "The next question opens <day, time>". 1 live item: skip Choose and open it directly. 2–5 live items: show Choose. |
| **Choose** | Up to 5 rows in the vendor's slot order, showing icon, title, subtitle and type. |
| **A little about you (optional)** | Only when the vendor enables it. Employment type, department and shift as pill fields, each with "Prefer not to say", plus Next and Skip. Use the same pill pattern as the existing demographics fields. |
| **Rate + React** | Question, 2–6 reactions, optional intensity +1 to +5, consent checkbox and "Submit feedback". Submit is disabled until the required fields are filled. |
| **Trivia question** | Full-width A–D answer pills and "Submit answer". |
| **Trivia result** | Each part is a vendor option: Correct or Not quite, the answer, the fun fact, "% got it right today", and "How fun was today's trivia?" (reactions + intensity). |
| **Thank you** | "Your feedback was sent to <business>. It's anonymous." Countdown to reset. When more than one item is live, also show "Rate something else". |

Timers and rules (values come from the published config):
- Reset to Welcome N seconds after Thank you (default 8 s).
- Reset to Welcome after N seconds idle mid-flow (default 45 s). Returning to Welcome clears any half-finished answer.
- Lockout between responses (default 20 s) to stop repeat answers.
- Schedules run on the device by themselves. A schedule change must not need a republish.

---

## 2. Before you start (dependencies)

Do not build against guesses. Get these from the backend team first and note them in this file:

1. **Kiosk API contract** (proposed endpoints, confirm the names):
   - `POST public/kiosk/pair` `{ code }` → `{ device_token, kiosk_id }`
   - `GET  public/kiosk/config` (device token) → published version: business, kiosk, items, schedules, trivia settings, timers, about-you config, reactions
   - `GET  public/kiosk/trivia/next?item_id=` → next trivia question (the server applies "random, no repeat" or fixed order)
   - `POST public/kiosk/responses` → one or many queued responses (batch, for the offline queue)
   - `POST public/kiosk/heartbeat` → online status, battery, app version, current config version
2. **Error codes**: unpaired or revoked device, expired code, wrong code, rate limited, version outdated.
3. **Open questions in the spec (pages 18 and 21) that block this repo**:
   - Web page (PWA) or native app? This doc assumes a **web page / PWA** at `kiosk.rateandreact.com`.
   - Whether the offline queue and rollback are confirmed (marked "proposed" in the spec).
4. **Hosting**: is `kiosk.rateandreact.com` a separate build of this repo or a route in it? Recommended: a route in this repo (`/kiosk`) plus a separate domain or env pointing at it.

---

## 2a. Current status: built on a mock API

The module is implemented end to end against a local mock, because the kiosk endpoints don't exist yet.

- **Contract and types:** `src/api/kiosk.ts`. The proposed endpoints from section 2 are implemented as real HTTP calls, with a device-token header (`x-device-token`) and typed results (`ok | unpaired | rate_limited | error`; pairing adds `invalid_code | expired_code`). **Share this file with the backend team** so they can confirm or correct the field names.
- **Mock:** `src/api/kioskMock.ts`, with sample data from the prototype. Delete it when the API is live.
- **Switch:** `VITE_APP_KIOSK_MOCK`. Empty or `true` uses the mock. `false` calls the real API.
- **Mock test knobs** (mock mode only): `/kiosk?scenario=cafe|single|closed|about`, `?at=2026-12-21T07:00` (start the kiosk clock at that local time), `?unpair=1` (forget the pairing). Pair code `123456` pairs, `000000` is expired, and anything else is wrong. Responses the mock receives are kept in `localStorage["kiosk.mock-responses"]`.

Assumptions the backend must confirm (all live in `src/api/kiosk.ts`):
1. Unpaired or revoked device: HTTP 401/410, or error `KIOSK_UNPAIRED` / `KIOSK_REVOKED`. Expired pair code: 410 or `PAIR_CODE_EXPIRED`. Wrong code: 404/422 or `PAIR_CODE_INVALID`.
2. `POST responses` returns `{ accepted: client_id[] }`. Ids it already stored must also count as accepted (idempotent retries).
3. `POST heartbeat` returns `{ config_version }`. A higher number makes the kiosk re-fetch the config.
4. Random schedules carry a `seed` (and optional per-date `windows`). The kiosk derives a 2-hour window between 9 AM and 4 PM from seed + business date.
5. Trivia questions include `correct_index`, so the result screen also works offline.

Where things live: `src/pages/kiosk/` (page, flow reducer, screens), `src/utils/kioskSchedule.ts`, `src/utils/kioskStorage.ts`, and `src/hooks/useKiosk*.ts`. Reused components got optional props only: `ReactionPicker` (`selectedType`, `large`), `SurveyReactionRow` (`visibleCount`, `large`) and `ContactConsentField` (`label`, `className`). `getData` gained the same `skipRateLimitGate` option `postData` already had. The trivia in `SurveyForm.tsx` is a plain multiple-choice question with no result UI, so nothing was extracted from it. The A–D pills live in `screens/TriviaScreen.tsx`.

---

## 3. Development steps

Work on branch `feature/kiosk`. Keep the existing `/:slug` QR flow untouched. Kiosk mode must not change QR behavior.

### Step 1: Routing and kiosk shell
- Add the `/kiosk` route in `src/App.tsx`, declared **before** `/:slug` so it isn't caught as a slug.
- Create `src/pages/kiosk/Kiosk.tsx`. It is a state machine with the states `pairing | welcome | closed | choose | about | rate | trivia | triviaResult | thanks`.
- Kiosk layout: full-screen, no browser scroll, big tap targets, no `Footer` links that leave the page. Keep the "Powered by Rate + React AI" footer.
- Add any new env vars to `.env.sample` (for example `VITE_APP_KIOSK_MODE`).

### Step 2: API layer
- Add the kiosk calls to `src/api/index.ts`, or a new `src/api/kiosk.ts`, using the existing `getData` / `postData` / `apiHeader` from `src/utils/ApiHelper.ts`.
- Return a typed union result like `ScanQrResult` (`ok | unpaired | error | rate_limited`), so the page branches cleanly.
- Add a device-token header to every kiosk call.

### Step 3: Pairing
- Pairing screen with 6 digit boxes and a "Pair kiosk" button.
- On success, save `device_token` and `kiosk_id` to `localStorage`. On a revoked-device error, clear them and return to pairing.
- Show clear messages for a wrong code and an expired code (codes expire after 15 minutes).

### Step 4: Config load and local schedule engine
- Fetch the published config on load and cache it in `localStorage`, so the kiosk still starts when offline.
- Create `src/utils/kioskSchedule.ts` (pure functions, no React), ported from `isLive`, `liveAt` and `nextOpen` in the prototype:
  - `always`
  - `window`: set days and hours, including overnight windows such as **6 AM → 6 AM** (Monday's question stays live until Tuesday 6 AM)
  - `random`: a 2-hour window between 9 AM and 4 PM, new each day. **The server must provide the seed or the window**, so every kiosk agrees.
  - Manual on/off overrides the schedule.
  - Evaluate in the **business time zone** from the config, not the tablet's time zone.
- Re-evaluate every minute so items switch on and off without a reload.
- Re-fetch the config when the heartbeat reports a newer version.

### Step 5: Customer screens
- Welcome → (Choose) → (About you) → Rate or Trivia → Thank you → back to Welcome, following section 1.
- **Reuse** the existing pieces instead of copying them: `ReactionPicker`, `SurveyReactionRow`, `ContactConsentField`, `ProfilePromptField`, `SmartImage`, `ExperienceHeader`. If a component needs a kiosk variant, add a prop rather than forking the file.
- Trivia already exists in `SurveyForm.tsx`. Pull the answer-pill and result UI out into shared components, then use them in both places.
- Keep each screen in its own small component under `src/pages/kiosk/screens/`.

### Step 6: Timers, reset and lockout
- One `useKioskTimers` hook that handles the idle reset, the Thank-you reset and the lockout.
- Any tap resets the idle counter.
- A reset clears the selected item, reaction, intensity, trivia answer and about-you answers.

### Step 7: Submit and offline queue
- Submit goes into a local queue first, then the queue is sent. On failure, keep it and retry when the connection returns (`useNetworkStatus` already exists).
- Give each response a client-generated id, so a retry never creates a duplicate.
- Thank you shows straight away. Never block the customer on the network.

### Step 8: Heartbeat
- Send a heartbeat every 60 s (confirm the interval): online, battery (`navigator.getBattery` where supported), current config version, app version.
- The vendor panel uses this for "Online / Offline 42 min" and the offline email alert.

### Step 9: Kiosk hardening
- Block pinch-zoom, text selection and the context menu on long-press. Prevent pull-to-refresh.
- Keep the screen awake with the Wake Lock API where supported.
- Recover from errors without a white screen: fall back to Welcome.
- Add the PWA manifest (full-screen display) if PWA is confirmed.
- The tablet itself is locked with Android screen pinning or iPad Guided Access. That is device setup, not code.

### Step 10: Test
- Walk every path at different times: 0, 1 and 2–5 live items; trivia days; the overnight window; the random window.
- Unplug Wi-Fi, submit 3 responses, reconnect, and confirm they arrive once.
- Confirm the timers and lockout.
- Run `npm run lint` and `npm run typecheck`, then `npm run build`.

---

## 4. Done checklist

Ticked items work in mock mode. Each needs a re-check against the real API.

- [x] `/kiosk` route works and `/:slug` QR flow is unchanged
- [x] Pairing, unpair and expired-code handling
- [x] Config cached, kiosk starts offline
- [x] Schedule engine: always, set hours, overnight, random, manual off, business time zone
- [x] Welcome, Choose, About you, Rate, Trivia, Trivia result, Thank you, Nothing live
- [x] Idle reset, Thank-you reset, lockout (per item: the answered item is locked for that person; others stay open. Returning to Welcome clears it, so the next customer can start at once)
- [x] Offline queue with no duplicates
- [x] Heartbeat sending (mock logs it to the console)
- [x] Lint, typecheck and build pass with zero warnings
- [ ] Switch to the real API (`VITE_APP_KIOSK_MOCK=false`) and re-test every item above
- [ ] PWA manifest (waiting on the PWA vs native decision)

## 5. Not in this repo

These belong to the other panels: the setup wizard, Kiosks list, pairing-code generation, trivia bank upload, distribution lists, combined results (`app-rate-and-react`), and plan limits and fleet oversight (`Rate-React`).
