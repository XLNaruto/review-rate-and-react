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
| **Rate + React** | Question, the item's reactions, optional intensity +1 to +5 and "Submit feedback". Submit is disabled until the required fields are filled. |
| **Trivia question** | Full-width A–D answer pills and "Submit answer". |
| **Trivia result** | Each part is a vendor option: Correct or Not quite, the answer, the fun fact, "% got it right today", and "How fun was today's trivia?" (reactions + intensity). |
| **Thank you** | "Your feedback was sent to <business>. It's anonymous." Countdown to reset. When more than one item is live, also show "Rate something else". |

Timers and rules (values come from the published config):
- Reset to Welcome N seconds after Thank you (default 8 s).
- Reset to Welcome after N seconds idle mid-flow (default 45 s). Returning to Welcome clears any half-finished answer.
- Lockout after a visit (default 20 s) before the next customer can start.
- The server sends 7 days of live windows and daily questions; the tablet checks them against server time, so it keeps working offline.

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

## 2a. Current status: real API only

The kiosk calls the backend API directly. There is no mock any more. As of 2026-12-23 the kiosk routes return `404 Route … not found` on `api.dev.rateandreact.com`, so pairing shows "Something went wrong on our side" until the backend deploys them.

- **Contract:** the backend's frontend guide §4 (tablet app) and `kios/KIOSK_TABLET_API.md`. All of it is in `src/api/kiosk.ts`. Paths are relative to `VITE_APP_API_URL`, and every call except pairing sends `Authorization: Kiosk <device_token>`. `toKioskConfig()` maps the wire format onto the internal `KioskConfig` the screens use, so a backend rename only touches that file.

| Call | Use |
|---|---|
| `POST kiosk/pair` `{ code, app_version }` | 201 `{ device_token, kiosk, heartbeat_interval_seconds }`. The token is stored once. |
| `GET kiosk/config` | ETag / `If-None-Match` / 304. Fetched on start, every 5 min, every minute while blocked. Cached on the tablet (7 business days of schedule). |
| `POST kiosk/heartbeat` `{ app_version, battery_pct?, queued_count }` | Every `heartbeat_interval_seconds`, also while Closed / Not set up. The reply's `server_time` updates the clock offset. |
| `POST kiosk/submissions` `{ submissions: [...] }` | Batches of up to 50, oldest first. A 200 settles every answer in the batch (`accepted`, `duplicate`, `rejected`; rejected ones are logged with `reason` and `detail`, e.g. `not_live` / `SURVEY_CLOSED`, and the config is loaded again). Any other reply keeps the batch for a retry with backoff. |

- **What is live:** the server sends absolute `live_windows` and per-business-day `questions`. An item is live when server-now is inside one of its windows; a survey or trivia item also needs a `questions` entry with `start ≤ now < end`. "The next question opens" is the next window start, or `next_opening_at`. The tablet no longer runs its own schedule engine. The windows already follow the survey's own open and close times, and a survey that is over leaves the config by itself. A new config takes over between items (Welcome, Choose, Thank you).
- **Server time:** `server_time` from the config and from every heartbeat sets the offset; liveness and `answered_at` use server time.
- **Flow:** Welcome → About you (if `about_you.ask`) → Choose (skipped with one live item) → item → Thank you. Each visit gets a new `session_id`; "Rate something else" keeps it, a reset starts a new one. An item answered in the visit can't be picked again (the server would answer `duplicate`). After a visit that sent an answer, Welcome waits `lockout_seconds` ("Ready in N").
- **Items:** product / location → `question_text`, the reactions in `reaction_ids` order (null = the vendor's whole set), 1–5 when `ask_intensity`; sends `reaction` (type slug) and `intensity`. Survey → each of the day's `question_ids` in turn (multiple choice, reaction, 1–5); sends `answers`. Trivia → the day's question (no right answer on the tablet) → "How fun was it?" when `trivia_settings.ask_fun_rating` → sent online at once; the result (`correct`, `correct_option`, `fun_fact`, `pct_right`, each null when off) comes from the reply's `trivia[]`. Offline or no reply within 8 s: a plain "Thanks!" and the answer stays queued.
- **About you:** built-in questions from `about_you.prompts` with choices from `about_you.options` (age is a number), then the vendor's `about_you.profile` questions. Only a profile question with `mode: "required"` is required (then there's no Skip). The same `about_you` goes with every answer of the visit. `notice` is shown when set.
- **Every answer** carries `client_submission_id`, `session_id`, `config_version`, `item_id`, `answered_at` (server time) and `completion_ms`.
- **Pairing code check:** exactly 6 digits, the same rule as the API. Spaces and dashes in a pasted code are ignored. A paste with more than 6 digits is rejected with a message (never cut down to 6), and an incomplete code never reaches the API, so it doesn't use up one of the 10 tries allowed per 15 minutes. A 429 locks the screen with a countdown from `x-ratelimit-reset` / `Retry-After`. No connection, a server error, and a wrong code each get their own message.

Errors: `401 KIOSK_TOKEN_MISSING` / `KIOSK_TOKEN_INVALID` on any call → forget the token and pair again. `403 KIOSK_DISABLED` / `VENDOR_SUSPENDED` on the config → "Closed", retry every minute. `404 KIOSK_NOT_PUBLISHED` → "Not set up yet", retry every minute. `403 VENDOR_SUBSCRIPTION_LOCKED` or `429` on submissions → keep the queue and retry. Pairing: `401 KIOSK_PAIRING_CODE_INVALID` covers a wrong, expired or used code; `400 VALIDATION_ERROR` means the code was not 6 digits.

To confirm with the backend (the guide names the fields, not every shape; the parsing in `src/api/kiosk.ts` accepts the likely variants):
1. The submissions reply's list key (read as `results`, `submissions` or a bare array) and whether each result echoes `client_submission_id` (otherwise matched by position).
2. The shape of `about_you.prompts` and `about_you.options` (read as a list of keys, a list of `{ key, mode }`, or a `{ key: mode }` map; options as strings or `{ value, label }`).
3. The fields of `items[].questions[]` (read as `{ id, text, type, options }`) and whether `pct_right` is 0–100.
4. CORS must allow `Authorization` and `If-None-Match` and expose `ETag`, or the 304 caching never happens.

Where things live: `src/pages/kiosk/` (page, flow reducer, screens), `src/utils/kioskSchedule.ts`, `src/utils/kioskStorage.ts`, and `src/hooks/useKiosk*.ts`. Reused components got optional props only: `ReactionPicker` (`selectedType`, `large`), `SurveyReactionRow` (`visibleCount`, `large`) and `ContactConsentField` (`label`, `className`). `getData` gained the same `skipRateLimitGate` option `postData` already had. The A–D pills live in `screens/TriviaScreen.tsx` and are reused for survey multiple-choice questions; the 1–5 buttons are `PointsRow` in `KioskUi.tsx`.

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
- Show one clear message for a wrong or expired code (the API does not tell them apart).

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

Ticked items were built and tested against a local mock that has since been removed. Each needs a re-check against the real API once it is deployed.

- [x] `/kiosk` route works and `/:slug` QR flow is unchanged
- [x] Pairing (backend API), unpair, wrong/expired-code message, Closed and Not-set-up-yet states
- [x] Config cached, kiosk starts offline
- [x] Liveness from `live_windows` + daily `questions` on server time
- [x] Welcome, Choose, About you, Rate, Trivia, Trivia result, Thank you, Nothing live
- [x] Idle reset, Thank-you reset, lockout after a visit, one answer per item per session
- [x] Offline queue with no duplicates
- [x] Heartbeat sending
- [x] Lint, typecheck and build pass with zero warnings
- [x] Real API only (mock and `VITE_APP_KIOSK_MOCK` removed)
- [ ] Re-test every item above against the deployed backend
- [ ] PWA manifest (waiting on the PWA vs native decision)

## 5. Not in this repo

These belong to the other panels: the setup wizard, Kiosks list, pairing-code generation, trivia bank upload, distribution lists, combined results (`app-rate-and-react`), and plan limits and fleet oversight (`Rate-React`).
