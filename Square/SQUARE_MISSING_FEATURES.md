# Square module: what is missing

What still has to be built in the **review panel** (customer) and the **vendor panel**, compared with the client's two PDFs. Checked against the code on 29 December 2026.

**In short:** most screens exist in both panels, but they are not connected to each other. The review panel does not save reviews, the vendor panel saves settings only in the browser, and both read Square through a local test connection. The backend is the largest missing part.

**Related files (same folder):** [SQUARE_WORKFLOW.md](SQUARE_WORKFLOW.md) explains the full flow and rules. [SQUARE_RECEIPT_LOOKUP.md](SQUARE_RECEIPT_LOOKUP.md) explains how to get products from a receipt number.

## Contents

1. [How to read this file](#1-how-to-read-this-file)
2. [What already works](#2-what-already-works)
3. [Review panel: missing](#3-review-panel-missing)
4. [Vendor panel: missing](#4-vendor-panel-missing)
5. [Backend: what both panels are waiting for](#5-backend-what-both-panels-are-waiting-for)
6. [Build order](#6-build-order)
7. [Before going live](#7-before-going-live)
8. [Questions for the client](#8-questions-for-the-client)

---

## 1. How to read this file

| Word | Meaning |
|---|---|
| **Must** | The basic flow (receipt → review → dashboard) does not work without it |
| **Should** | In the client's PDFs, but the basic flow works without it |
| **Optional** | Off by default, or marked optional in the PDFs |
| **Frontend** | Can be built now |
| **Backend** | Needs a backend endpoint first |
| **Both** | The screen can be built now, but it only works for real after the backend |

"Spec p.9" is the page number printed at the bottom of `Rate_React_Square_POS_Complete_Spec.pdf`; the PDF viewer shows one page more. "Mockup p.5" is the PDF viewer's page in `Square moc ups .pdf`.

**Code locations**

| Panel | Repository and branch | Main files |
|---|---|---|
| Review | `review-rate-and-react`, `Squaree` | `src/pages/square/`, `src/api/square.ts`, `src/data/squareDemo.ts`, `dev/squareSandbox.ts` |
| Vendor | `app-rate-and-react`, `square` | `src/pages/apiIntegration/square/`, `src/apis/square/`, `dev/squareSandbox.ts` |

The vendor tabs from Products to Activity were not committed yet when this file was written.

## 2. What already works

### Review panel: `/s/L014`

- Receipt number screen. It asks for the total when two sales share a number, and pauses for 15 minutes after five wrong tries.
- Finds the real sale and its products in the Square Sandbox during `npm run dev`.
- Review of the whole purchase or of single products: reaction, strength 1 to 5, one reason, optional comment.
- Messages for links that are already answered, expired or closed.
- "Verified purchase" on the thank-you screen, only when a receipt was used.
- Review without a receipt. This is our addition; neither PDF describes it.
- Kiosk screen `/kiosk/L014` with the store's QR code. The review happens on the customer's phone.

### Vendor panel: API & Integration → Square POS

| Tab | Works today |
|---|---|
| Overview | Real sales, setup steps, connection status |
| Connection | Real account and permissions |
| Locations & devices | Match Square stores to Rate + React locations, with suggestions |
| Products | Match Square items to products, with suggestions, or ignore an item |
| Receipts & invites | Turn invite methods on or off per store; download the receipt QR |
| Campaign rules | Create, edit, delete and turn on rules; see how many recent sales fit |
| Insights | Compare real sales; scores use example answers |
| Cases | List, details and "Mark as handled", on example answers |
| Activity | Real sales and refunds, and what the rules would do with each one |

## 3. Review panel: missing

### Summary

| ID | Missing | Priority | Needs |
|---|---|---|---|
| [R1](#r1-save-the-review) | Save the review | Must | Backend |
| [R2](#r2-real-store-codes-and-settings) | Real store codes and settings | Must | Backend |
| [R3](#r3-receipt-check-on-the-backend) | Receipt check on the backend | Must | Backend |
| [R4](#r4-link-each-product-review-to-the-right-product) | Link each product review to the right product | Must | Both |
| [R5](#r5-single-use-links) | Single-use links | Must for text, email, display and online invites | Both |
| [R6](#r6-one-answer-per-device) | One answer per device | Should | Backend |
| [R7](#r7-reaction-chosen-in-the-email) | Reaction chosen in the email | Should | Both |
| [R8](#r8-counter-and-table-qr) | Counter and table QR | Should | Both |
| [R9](#r9-kiosk-qr) | Kiosk QR: real store codes | Should | Backend |
| [R10](#r10-page-language) | Page language | Should | Both |
| [R11](#r11-currency) | Currency | Should | Both |
| [R12](#r12-full-receipt-details) | Full receipt details | Optional | Both |
| [R13](#r13-reward-points) | Reward points | Optional | Backend |

### R1. Save the review

- **Now:** `submitSquareReaction` keeps the review in the page's memory. The thank-you screen says "Your review was sent", but a refresh loses it.
- **Needed:** send each review to the backend, with an `Idempotency-Key` so a double tap or a retry is saved once.
- **Handle:** `201` saved, `409` already answered, `410` expired. The closed screens for these already exist.
- **Done when:** a review is still there after a refresh and appears in the vendor panel within 10 seconds.
- **Source:** Spec p.17

### R2. Real store codes and settings

- **Now:** only `L014` works. Its reactions, reasons, privacy mode and points come from `squareDemo.ts`. In the Sandbox, the business name comes from the env file's location, not from the code in the URL.
- **Needed:** load the store by its code: business and store name, the vendor's own reactions, reasons, privacy mode, points and currency.
- **Reasons:** they must come from the vendor's campaign rule (see [V7](#v7-send-rules-to-the-review-panel)). The review panel also has separate reason lists for a single product and for a visit without a receipt. The vendor panel has no setting for those two lists.
- **Done when:** two stores with different codes show their own name, reactions and reasons, and an unknown code shows the invalid-link page.

### R3. Receipt check on the backend

- **Now:** the page looks up the receipt through the local dev server. The count of wrong tries resets on refresh, so the pause is easy to avoid. The store code is not sent with the receipt number.
- **Needed:** the backend checks **store code + receipt number**, and the total when needed, within 10 days of payment. It counts wrong tries per device and returns a single-use session.
- **Done when:** a receipt from store A does not open at store B, and the pause survives a refresh.
- **Source:** Spec p.9 and p.11
- **Note:** the spec has no endpoint for this. See [section 5](#5-backend-what-both-panels-are-waiting-for).

### R4. Link each product review to the right product

- **Now:** with a receipt, a reviewed item is identified by its **line on the order** (`uid`). That number changes on every sale, so it does not say which product it is. Without a receipt, the Square catalog item ID is used.
- **Needed:** also keep Square's `catalog_object_id` from the order line. The backend turns it into the Rate + React product using the vendor's [product matches](#v5-products-automatic-matching-and-drafts).
- **Custom amounts:** they have no catalog ID, so they do not count toward a product.
- **Done when:** a review of "Latte" counts for the vendor's product "Latte", also after the item is renamed in Square.
- **Source:** Spec p.7

### R5. Single-use links

- **Now:** only the store link `/s/:locationCode` exists. The existing `/l/:token` links are for surveys, QR codes and kiosks.
- **Needed:** a page for `/c/:token`. The token already proves the sale, so the receipt screen is skipped and the reaction screen opens first.
- **Used by:** text, email, customer display, NFC tap and Square Online.
- **Link states:** issued, opened, submitted, expired, skipped, revoked.
- **Done when:** a link opens the right order, works once, still works on day 9 and is expired on day 11. Opening it without finishing saves nothing.
- **Source:** Spec p.9, p.11 and p.17

### R6. One answer per device

- **Now:** nothing recognizes a device after a refresh.
- **Needed:** one answer per device for each receipt number. Several people may still review the same order from their own phones. Unusual activity is flagged, not blocked.
- **Decide first:** we let a customer review the whole purchase **and** each product. The spec describes one reaction per link. See [question 1](#8-questions-for-the-client).
- **Source:** Spec p.11

### R7. Reaction chosen in the email

- **Needed:** the email shows the reactions as links. Tapping one opens the page at the strength step, with that reaction selected. The review is saved only when the customer finishes, because mail scanners also open links.
- **Depends on:** R5
- **Source:** Spec p.9

### R8. Counter and table QR

- **Needed:** a link that carries the store and the counter or table. The customer does not type a receipt number. The backend links the review to the closest sale there, within 20 minutes of payment by default.
- **Screen:** never show "Verified purchase" for these, because they are only likely matches.
- **Source:** Spec p.9 and p.11, Mockup p.5

### R9. Kiosk QR

- **Decision:** the kiosk shows only the location's QR code. It does not list recent orders and does not take the review itself. This replaces the "Exit tablet" in the PDFs (Spec p.9, Mockup p.5).
- **Now:** `/kiosk/:locationCode` shows the QR full screen. Scanning it opens `/s/:locationCode` on the customer's phone, where they enter the receipt number or continue without one. Only `L014` works.
- **Needed:** real store codes, from [R2](#r2-real-store-codes-and-settings).
- **Not changed:** the paired kiosk at `/kiosk` (products, locations, surveys and trivia) is a separate feature.

### R10. Page language

- **Now:** all Square screens are in English.
- **Needed:** the page follows the store's language, then the phone's language where the vendor allows it.
- **Source:** Spec p.10. The list of languages is still open (Spec p.29).

### R11. Currency

- **Now:** `formatCents.ts` always shows US dollars.
- **Needed:** use the sale's currency. Some currencies, such as JPY, have no cents.

### R12. Full receipt details

- **Now:** the page shows products, prices and the final total.
- **Could add:** subtotal, discount, tax and tip, so the customer recognizes the receipt. Square returns all of these with the order.
- **Not in the PDFs.** Add it only if the client wants it.

### R13. Reward points

- **Now:** the thank-you screen shows 10 sample points after a receipt review. Nothing is added to any account.
- **Needed:** show points only when the backend confirms they were given. They need a known member, are given once per link, and are the same for any answer.
- **Until then:** hide the points line in the real product.
- **Source:** Spec p.12

## 4. Vendor panel: missing

### Summary

| ID | Missing | Priority | Needs |
|---|---|---|---|
| [V1](#v1-connect-with-square) | Connect, re-authorize and disconnect | Must | Backend |
| [V2](#v2-save-settings-on-the-backend) | Save settings on the backend | Must | Backend |
| [V3](#v3-real-receipt-link-per-store) | Real receipt link per store | Must | Backend |
| [V4](#v4-real-answers-in-insights-and-cases) | Real answers in Insights and Cases | Must | Backend |
| [V5](#v5-products-automatic-matching-and-drafts) | Products: automatic matching and drafts | Should | Part frontend |
| [V6](#v6-map-the-journey) | Map the journey (setup step 3) | Should | Both |
| [V7](#v7-send-rules-to-the-review-panel) | Send rules to the review panel | Must | Backend |
| [V8](#v8-matching-settings) | Matching settings | Should | Both |
| [V9](#v9-privacy-staff-names-and-points) | Privacy, staff names and points | Should | Both |
| [V10](#v10-launch-checklist-and-history-import) | Launch checklist and history import | Should | Both |
| [V11](#v11-cases-follow-up) | Cases: follow-up | Should | Both |
| [V12](#v12-activity-live-events-and-alerts) | Activity: live events and alerts | Should | Backend |
| [V13](#v13-insights-more-numbers) | Insights: more numbers | Should | Both |
| [V14](#v14-brand-language-and-quiet-hours) | Brand, language and quiet hours | Should | Both |
| [V15](#v15-plans-and-roles) | Plans and roles | Should | Both |
| [V16](#v16-csv-upload) | CSV upload | Optional | Both |
| [V17](#v17-claude-suggestions) | Claude suggestions | Optional | Backend |

### V1. Connect with Square

- **Now:** the screens are built: connect, choose permissions, re-authorize, reconnect, disconnect, and the success, cancelled, failed, waiting and expired messages. Locally, the dev server connects a Sandbox account through Square's own approval page (`dev/squareConnection.ts`), and every vendor opened in that browser shares it. Square is hidden in every build.
- **Still missing:** the backend's connection APIs, see [SQUARE_API.md](SQUARE_API.md#41-connect-and-disconnect).
- **Needed:**
  1. **Connect Square** opens Square's own approval page.
  2. Square sends the vendor back to our page, which shows success, cancelled or failed.
  3. **Re-authorize**, for an expired connection or new permissions.
  4. **Disconnect**, where the vendor chooses to keep or delete imported orders.
- **Permissions list:** add shifts, appointments, subscriptions, invoices and gift cards. The last four depend on the industry.
- **Show "Connected" only** after the first verified event from Square.
- **Done when:** two vendors can connect two different Square accounts and never see each other's data.
- **Source:** Spec p.5 and p.24, Mockup p.2

### V2. Save settings on the backend

- **Now:** store matches, product matches, invite methods, rules and handled cases are saved in the browser. Another computer or team member does not see them.
- **Needed:** save all of them per vendor. The functions to replace are in `src/apis/square/index.ts`.
- **Also:** record who changed what in the activity log, and handle two people editing at once.
- **Done when:** a rule made on one computer appears on another.

### V3. Real receipt link per store

- **Now:** every store shows the same test link (`localhost`, code `L014`). A phone cannot open it.
- **Needed:** the backend gives every matched store its own fixed code and a public `https` link of at most 255 characters. That is Square's limit.
- **The code must never change**, because it is printed on receipts.
- **Then:** remove the "Test link" warning in `InvitesTab.tsx`.
- **Also add:** a "I added this link in Square" checkbox per store, because we cannot check that ourselves.
- **Source:** Spec p.9 and p.22

### V4. Real answers in Insights and Cases

- **Now:** "Show example answers" displays made-up answers from `exampleAnswers.ts`, clearly labelled.
- **Needed:** load real reviews linked to Square sales, then delete the example file and its banner.
- **Reaction values:** the EXI Pulse needs a value from −1 to +1 for every reaction. The vendor panel's reactions only have "counts as positive", so a value and a class (positive, neutral, negative) must be added to the reaction library.
- **Refunds:** keep the review and mark it as refunded.
- **Source:** Spec p.10, p.18 and p.19

### V5. Products: automatic matching and drafts

| What the PDFs ask | Now | Needs |
|---|---|---|
| Suggest at 80% similar or more | Works | – |
| Match automatically at 95% or more | The vendor must click | Frontend |
| New Square items become draft products | Shows "New" with a link to Products | Backend |
| Ignore gift cards | Works | – |
| Ignore service charges, tips, bags and open-price items | Vendor ignores items by hand | Frontend |
| "Rules for the future" checkboxes | Missing | Both |
| Use Square categories as product categories | Missing | Both |
| Track sizes and extras separately, if wanted | Always counted under the main item | Both |
| Sales over 90 days | Shows 30 days | Frontend |

- **Draft products:** the Products page requires an image for a new product. Decide whether a draft may be without one.
- **Source:** Spec p.7, Mockup p.3

### V6. Map the journey

This is setup step 3 of 4 in the PDFs. The whole screen is missing.

- **Stages:** order created → accepted → ready → paid → picked up, with typical times. Square only has these times when the store uses its order or kitchen flow. Otherwise only the order and payment times exist.
- **Places:** match every device, order source and pickup type to a place, such as "Front counter".
- **Staff areas:** match Square roles to staff areas, such as Cashier to Front of house.
- **Used by:** counter QR matching (R8), wait times (V13) and the Experience Map.
- **Source:** Spec p.8, Mockup p.4

### V7. Send rules to the review panel

- **Now:** a rule has reasons, a share of sales and a repeat limit, but it affects only the Activity preview.
- **Needed:** the review panel shows the rule's reasons, and the backend uses the rule for every sale.
- **Repeat limit:** Activity cannot check it, because it needs to recognize the customer. The backend must.
- **Rule order:** a sale uses the first rule that fits, but the vendor cannot change the order yet. Add move up and move down.
- **"Pickup order" rules:** today this means any pickup sale. It should start when the order is ready or picked up.
- **Source:** Spec p.12, Mockup p.8

### V8. Matching settings

This is setup step 4 of 4 in the PDFs.

- **Time window** for likely matches: 5 to 60 minutes, 20 by default.
- **Unlink or relink** a review and its order, with every change logged.
- **Filter:** include or exclude likely matches in reports.
- **Source:** Spec p.11, Mockup p.5

### V9. Privacy, staff names and points

| Setting | Default | Choices |
|---|---|---|
| Privacy mode | Confidential | Anonymous, Confidential, Identifiable |
| Staff names | Off | On shows them to managers and above only |
| Reward points | Off | The vendor sets the amount; not available in Anonymous mode |

The review panel already shows the right privacy text for each mode, but it uses sample data.

**Source:** Spec p.12, p.22 and p.24

### V10. Launch checklist and history import

- **Now:** Overview shows four setup steps.
- **Launch checklist:** a campaign must not start before an action owner, a re-measure date and a privacy mode are chosen, and the required Square permissions are given.
- **History import:** show the progress of the 90-day import.
- **Test sale:** guide the vendor to make one sale and confirm that it arrived.
- **Source:** Spec p.13 and p.22

### V11. Cases: follow-up

- **Now:** a case can only be marked as handled.
- **Needed:**
  - an owner for each case, and an internal note
  - a drafted reply that a manager approves, edits or skips; **nothing is sent without approval**
  - a reply only when the customer is known and agreed to be contacted, otherwise an internal task
  - a new measurement after 14, 30 or 60 days, showing the score before and after
- **Source:** Spec p.21, Mockup p.12

### V12. Activity: live events and alerts

- **Now:** Activity loads sales when the page opens and shows what the rules **would** do.
- **Needed:** the real events and decisions from the backend, including ignored duplicates and failed events.
- **Sync health:** last event per store, events waiting, and unmatched items and devices.
- **Alerts:** Square disconnected, no events for 30 minutes at an open store, and a new store found.
- **Source:** Spec p.23, Mockup p.13

### V13. Insights: more numbers

- Response rate per 100 orders
- Wait time compared with feeling
- Difference in spend between a good and a bad reaction
- Results by team member, for managers only and optional
- A choice of 30 or 90 days. Everything shows 30 days now.
- Open a number to read the reviews behind it
- Square sales on the main dashboard

**Source:** Spec p.18 to p.20, Mockup p.9 to p.11

### V14. Brand, language and quiet hours

- Brand look and page language per store
- Quiet hours without invites, for example 11 pm to 7 am

**Source:** Mockup p.6

### V15. Plans and roles

- **Plans:** Square is for Professional and Organization. Essentials sees an upgrade message. There is no plan check now.
- **Roles:** only Owners and Admins may connect or disconnect. Today anyone with the "edit integrations" permission can change every Square setting.
- **Source:** Spec p.5

### V16. CSV upload

A backup for when Square is not reachable: the vendor uploads a daily sales file, matched by time and store.

**Source:** Spec p.3 and p.5, Mockup p.5

### V17. Claude suggestions

Weekly findings, suggested reasons for a rule and drafted replies. These need real answers first (V4).

**Source:** Mockup p.1, p.8 and p.12

## 5. Backend: what both panels are waiting for

We have not seen the backend code, so check first what already exists.

### Endpoints

All endpoints, with request and response examples, are in [SQUARE_API.md](SQUARE_API.md).

**Spec change needed:** its example body for `POST /v1/reactions` has no field for the reviewed product. Our version adds an optional `item_id`, or product reviews cannot be saved.

### Background work

- Keep each vendor's Square token encrypted and refresh it in time.
- Check Square's signature on every event and ignore repeated events.
- Store orders, payments and refunds. Import the last 90 days.
- Decide on an invite for every sale, using the vendor's rules. The vendor panel's preview in `src/apis/square/invites.ts` shows the expected result, without the repeat limit.
- Link reviews to orders, exact matches first and then likely ones.
- Send texts and emails, with recorded consent and a way to stop them.
- Every night, compare yesterday's orders with Square and fill any gaps.
- **Never write to Square** and never store card numbers.

## 6. Build order

Each step can be tested before the next one starts.

| Step | Work | Items | Result |
|---|---|---|---|
| 1 | Connect Square and store orders | V1, webhooks, order storage | A vendor sees their own sales |
| 2 | Save settings and create store codes | V2, V3 | Every store has a real receipt QR |
| 3 | Receipt review | R1, R2, R3, R4, R9, V7 | **The basic flow works from receipt to saved review** |
| 4 | Real results | V4, V11, V12 | Vendors see reviews, cases and live activity |
| 5 | More ways to invite | R5, R7, R8, V8 | Text, email, display, online and counter QR |
| 6 | Full setup | V5, V6, V9, V10, V14, V15 | The setup matches the PDFs |
| 7 | Extras | R13, V13, V16, V17 | Points and deeper insights |

R6, R10, R11 and R12 can be added at any time after step 3. R11 is needed before the first store outside the US.

**Frontend work that can start now:** automatic 95% product matching and ignoring non-products (V5), moving rules up and down (V7), and keeping the catalog ID on each product (R4).

## 7. Before going live

- [ ] Remove the sample data in the review panel (`squareDemo.ts`). **Unlike the vendor panel, the review page is not hidden in builds:** in a deployed build, `/s/L014` would show the sample store "Harbor Coffee Co." and accept sample receipts.
- [ ] Replace the `localhost` link in the vendor panel.
- [ ] Remove the example answers in the vendor panel.
- [ ] Turn on Square in vendor builds (`SQUARE_AVAILABLE`), only after V1 works.
- [ ] Remove both `dev/squareSandbox.ts` files, or keep them for local testing only.
- [ ] Keep Square tokens only on the backend, never in a `VITE_` variable. Replace any token that was ever shared or shown in a screenshot.
- [ ] Test with a real printed receipt on 58 mm and 80 mm paper.
- [ ] Test a refund, a pickup order and a split bill. The Sandbox account has none yet, so these are covered only by automated tests in the vendor panel.
- [ ] Go through the test checklist in [SQUARE_WORKFLOW.md](SQUARE_WORKFLOW.md#13-test-checklist).

## 8. Questions for the client

1. **Reviews per receipt:** may one customer review the whole purchase and every product, as built now? The spec describes one reaction per link.
2. **Review without a receipt:** keep it? Neither PDF asks for it. The spec keeps answers without a matched sale as "unverified".
3. **Link domain:** which short domain will be printed on receipts, and who owns it?
4. **Values that differ between the PDFs:** link validity (10 days or 24 hours), share of sales (20% or 40%) and repeat limit (7 or 14 days). The panels use the spec's 10 days, 20% and 7 days.
5. **Menu place:** keep Square inside "API & Integration", or give it its own "POS & Loyalty" menu? The mockups show both.
6. **Texts and emails:** which provider, and what consent wording?
7. **Languages:** which ones, and for which stores?
8. **Points:** what can customers do with them?
