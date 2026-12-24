KIOSK TABLET API: SCREEN 1 (PAIR) AND SCREEN 2 (WELCOME)
==========================================================

Base URL:    {BASE_URL}/kiosk
Swagger:     {BASE_URL}/kiosk/docs
Body format: JSON (Content-Type: application/json)
Times:       every timestamp is an ISO-8601 UTC string


----------------------------------------------------------
ERROR FORMAT (same for every API)
----------------------------------------------------------

{ "error": "KIOSK_PAIRING_CODE_INVALID", "message": "Human-readable text", "details": {} }

- Check the "error" field in your code. Never check "message".
- "details" is sent only on some errors.
- If the body fails validation, the API returns 400 VALIDATION_ERROR,
  with details: [{ field, code, message }].


==========================================================
API 1: PAIR THE TABLET (Screen 1: 6-digit code screen)
==========================================================

POST /kiosk/pair

Run this only once, when staff set up the tablet.
The vendor gets the 6-digit code from the vendor app and types it on the tablet.
This API does NOT need a token.

Request body:
{
  "code": "123456",          // required, exactly 6 digits
  "app_version": "1.0.0"     // optional, max 50 characters
}

Success: 201 Created
{
  "device_token": "....",                      // long secret string
  "kiosk": {
    "id": "uuid",
    "name": "Front desk tablet",
    "location_id": "uuid"
  },
  "heartbeat_interval_seconds": 60
}

IMPORTANT:
- The API sends "device_token" ONLY ONCE. Save it in permanent storage
  (for example localStorage or IndexedDB) at once.
- Send it on every later call as this header:

    Authorization: Kiosk <device_token>

- When pairing works, go to the loading screen and call API 2.

Errors:
| Status | error                      | What the tablet shows                         |
|--------|----------------------------|-----------------------------------------------|
| 400    | VALIDATION_ERROR           | "Enter the 6-digit code"                      |
| 401    | KIOSK_PAIRING_CODE_INVALID | "That code is wrong or has expired"           |
| 429    | (too many tries)           | "Too many tries, wait a few minutes"          |

Limit: 10 tries per IP address every 15 minutes.


==========================================================
API 2: GET KIOSK CONFIG (Screen 2: Welcome screen)
==========================================================

GET /kiosk/config

Header (required):
  Authorization: Kiosk <device_token>

Optional header (for caching):
  If-None-Match: <last ETag you received>

When to call:
- Right after pairing works
- Every time the app starts
- Every few minutes, and at least once a day
- When the heartbeat API says a newer version exists

Success: 200 OK (with an "ETag" response header; save it)
If nothing changed since your ETag: 304 Not Modified with NO body.
Keep using your saved config.

Response body:
{
  "version": 3,                        // send it back as "config_version" on submissions
  "server_time": "2026-12-23T10:00:00.000Z",   // use this, not the tablet clock

  "business": {
    "name": "Voltava",
    "logo_url": "https://..."           // or null
  },

  "kiosk": {
    "id": "uuid",
    "name": "Front desk tablet",
    "location_id": "uuid",
    "location_name": "Main Street",     // or null
    "time_zone": "America/Chicago",
    "business_day_start_minute": 360,   // 360 = 6:00 AM local time
    "welcome_text": "Tell us how we did!"   // or null (then show your default text)
  },

  "timers": {
    "idle_reset_seconds": 60,       // no touch for this long: go back to Welcome
    "thank_you_reset_seconds": 10,  // Thank-you screen stays this long
    "lockout_seconds": 0            // wait before the next person can start
  },

  "about_you": { "ask": false, ... },   // optional "About you" step (later screen)
  "reactions": [ ... ],                 // emoji/reaction images (Screen 4)
  "items": [ ... ],                     // things to rate (Screen 3)
  "range": { "start": "...", "end": "..." },
  "live_windows": [ ... ],              // when each item is shown (Screen 3)
  "questions": [ ... ],                 // survey/trivia question per day (Screen 4)
  "next_opening_at": "..."              // or null
}

What the WELCOME screen uses:
- business.logo_url   -> logo
- business.name       -> business name
- kiosk.location_name -> location name
- kiosk.welcome_text  -> big welcome message
- Tap anywhere        -> next screen (Screen 3, "Choose")

Save the whole config on the device. It holds 7 days of schedule, so the
tablet keeps working when the internet is down. The other fields (items,
reactions, live_windows, questions, about_you) are for Screens 3 and 4.
A separate document covers them.

Errors:
| Status | error                | What the tablet does                                   |
|--------|----------------------|--------------------------------------------------------|
| 401    | KIOSK_TOKEN_MISSING  | Delete the saved token, go back to Screen 1 (pair)     |
| 401    | KIOSK_TOKEN_INVALID  | Delete the saved token, go back to Screen 1 (pair)     |
| 403    | KIOSK_DISABLED       | Show a "Closed" screen, retry every minute             |
| 403    | VENDOR_SUSPENDED     | Show a "Closed" screen, retry every minute             |
| 404    | KIOSK_NOT_PUBLISHED  | Show "Not set up yet", retry every minute              |
| 429    | (too many calls)     | Wait and retry (limit: 120 calls per minute)           |


----------------------------------------------------------
FLOW (Screens 1 and 2)
----------------------------------------------------------

App starts
  |
  |-- no saved token --> [Screen 1: Enter code] --POST /kiosk/pair--> save token
  |                                                                     |
  |-- saved token ------------------------------------------------------+
                                                                        |
                                                          GET /kiosk/config
                                                                        |
              200 / 304 --> [Screen 2: Welcome]   (tap --> Screen 3)
              401       --> delete token --> Screen 1
              403       --> [Closed] (retry)
              404       --> [Not set up yet] (retry)


Full guide in the repo: docs/kiosk/frontend-guide.md, section 4
