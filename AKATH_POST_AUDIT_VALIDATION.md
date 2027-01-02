# Akath Prakashan — Post-Audit Security Validation & Red-Team Report

**Target Platform:** Akath Prakashan (`https://akath-prakashan-one.vercel.app/`)  
**Validation Date:** January 2, 2027  
**Baseline Deployed Commit (Live):** `8cba7c5` (verified unchanged during Phase 6 passive re-check at `16:48:44Z–16:49:10Z`)  
**Validated Codebase State:** Local uncommitted working tree (post-audit fixes + **new Phase 1–5 red-team fixes** + dependency remediation)  
**Companion Reports:** [AKATH_SECURITY_AUDIT_REPORT.md](file:///Users/mivishvajeet/antigravity/अकथ-प्रकाशन-(Akath-Prakashan)-—-स्वतंत्र-मराठी-साहित्य-आणि-प्रकाशन-मंच/AKATH_SECURITY_AUDIT_REPORT.md) · [AKATH_SECURITY_REMEDIATION.md](file:///Users/mivishvajeet/antigravity/अकथ-प्रकाशन-(Akath-Prakashan)-—-स्वतंत्र-मराठी-साहित्य-आणि-प्रकाशन-मंच/AKATH_SECURITY_REMEDIATION.md)

> [!IMPORTANT]
> **Production Deployment Warning:** No code has been committed, pushed, or deployed. Live production (`https://akath-prakashan-one.vercel.app/`) is **still serving commit `8cba7c5`** with HTTP `200` on `/api/db/status`, the `Admin` tab on `/login`, `ownerUserId` in `/api/bootstrap`, and missing HTML security headers. All `PASS` results below apply to the **local working tree** unless explicitly marked **Live Verified**.

---

## 1. Phase 1 — Independent Validation of Previous 4 Critical Fixes

| Finding | Original Root Cause | Validation Attempt & Result | Alternative Bypasses Found & Fixed in This Pass | Status |
|---|---|---|---|---|
| **CRIT-01 — Phone Auth Account Takeover** | `POST /api/auth/phone-firebase` skipped `sign_in_provider`, `phone_number` match, and `accountStatus`. | Re-tested in-memory with forged tokens (`401 PHONE_IDENTITY_MISMATCH`). Inspected `verifyFirebaseGoogleIdentity` fallback path. | **NEW BYPASSES FOUND & FIXED:** (1) `verifyIdToken` errors fell through to `accounts:lookup` even on definitive token rejection (`auth/invalid-id-token`, `auth/id-token-expired`, `auth/id-token-revoked`, `auth/argument-error`, `auth/user-disabled`) — now returns `null` immediately on rejection errors. (2) Seeded admin `usr-seed-admin-1` shares publisher phone `9270282932`, allowing phone OTP / Firebase Phone login into admin accounts — now blocked with `403 PHONE_LOGIN_DISABLED` on `otp/request`, `otp/verify`, and `phone-firebase` unless `ALLOW_ADMIN_PHONE_LOGIN === 'true'`. | **PASS (Local)** |
| **CRIT-02 — Production Payment Forgery** | `POST /api/orders/:id/checkout-payment` self-signed & verified its own HMAC without a prod gate. | Re-tested in `NODE_ENV=production` even with valid owner/guest token (`403 SANDBOX_CHECKOUT_DISABLED`). | Checked `App.tsx` caller (`handleVerifyPayment`) and confirmed no bypass via alternate payment endpoints. | **PASS (Local)** |
| **CRIT-03 — Forged `emailVerified` & Guest-Order Hijack** | `otp/verify` trusted `req.body.email`; `google` forced `emailVerified = true` & skipped provider check. | Inspected `otp/verify`, `google`, and `linkGuestOrdersForUser`; confirmed `emailVerified: false` for OTP emails and `user.emailVerified` guard on email order linking. | **NEW BYPASS FOUND & FIXED:** Pre-account takeover on `POST /api/auth/google` — if an attacker previously registered an unverified password account using a victim's email, the attacker's password and sessions survived when the victim signed in with Google. Now rotates `passwordHash` and calls `invalidateUserSessions(user.id)` when upgrading `emailVerified: false → true`. | **PASS (Local)** |
| **CRIT-04 — Firestore Client-Authoritative `/orders` Create** | Non-admins could create orders with `paymentStatus: 'success'`, `grandTotal: 0`, fulfillment fields, or cancel `shipped` orders. | Independently inspected all 879 lines of `firestore.rules` + ran `npx eslint firestore.rules` (0 errors) + `vitest` rules parity checks (20/20). Verified `syncOrderToCloud` in `src/firebase/client.ts`. | `isBoundUserEmail` RE2 regex verified syntactically; `affectedKeys().hasOnly(['status', 'updatedAt'])` blocks `paymentStatus` tampering on cancel. **Emulator testing NOT possible in this environment** (no JDK, no `firebase-tools`, no `@firebase/rules-unit-testing`). | **NOT VERIFIED (Emulator Blocked)** |

---

## 2. New Vulnerabilities Discovered & Fixed During Post-Audit Red-Teaming

These findings were **not** caught in the initial audit — they were discovered by active end-to-end testing and deep line-by-line bypass hunting in this validation pass:

| New ID | Severity | Finding | Evidence / Impact | Fix Applied & Verification |
|---|---|---|---|---|
| **VAL-01** | **Critical** | **Same-Millisecond `author-${Date.now()}` ID Collision → Cross-Author IDOR** | During end-to-end Author A vs Author B testing, promoting two authors in the same ms assigned identical `linkedAuthorId`, letting Author B **read (`200`), view reviews (`200`), and edit (`200`) Author A's unpublished draft**. Also affected `ord-`, `ms-`, `tok-ver-`, `tok-rst-`, `out-rst-`, `usr-admin-`, `sub-`, `inq-`, `inv-`, `art-`, `promo-` IDs (`15` sites). | Appended `-${generateOpaqueToken(4)}` (and random suffix to generated slugs) across those 15 timestamp-only ID sites in `server.ts` (plus `book-csv-` in Batch A below). Re-tested: Author B now gets `404` on Author A draft/reviews and `403` on edit. *(Low remaining: 7 `Math.random()` ID sites & 3 short/timestamp slugs.)* |
| **VAL-02** | **High** | **Shared Admin Phone OTP Login** | Seeded admin `usr-seed-admin-1` has phone `9270282932` (same as public publisher contact number). Phone OTP or Firebase Phone matched the first account by phone. | Blocked phone OTP (`otp/request`, `otp/verify`) and `phone-firebase` for `role === 'admin'` unless `ALLOW_ADMIN_PHONE_LOGIN === 'true'`. Verified: `otp/request` for `9270282932` returns `403 PHONE_LOGIN_DISABLED`. |
| **VAL-03** | **High** | **Newsletter `unsubscribeToken` & Subscriber PII Disclosure** | `POST /api/newsletter/subscribe` returned the full `existing` subscriber object (name, topics, `unsubscribeToken`) to any unauthenticated caller submitting an existing email. | Return uniform `{ ok: true, message }` on both create and duplicate subscribe; generated `unsubscribeToken` with `generateOpaqueToken(16)` instead of `Math.random()`. Verified in Test 9. |
| **VAL-04** | **High** | **Cashfree Webhook Event/Status Conflict & Silent Failures** | `isSuccess` beat `isFailed` if `type: 'PAYMENT_SUCCESS_WEBHOOK'` arrived with `payment_status: 'FAILED'`; missing `payment_currency` defaulted to `'INR'` (in both webhook and `verifyCashfreeOrderStatusRemote`); distributed replay check swallowed errors instead of failing closed (`503`); `eventId` fallback used `order.updatedAt`. | Fixed precedence (`isFailed` wins, `isSuccess` requires agreement), required explicit `'INR'` currency & finite positive amount in both webhook and remote verification, failed closed (`503`) on replay-store error on Vercel/Firestore, and switched `eventId` fallback to `sigCheck.eventKey`. Verified: conflict returns `paymentStatus: 'failed'`, missing currency `400`, zero amount `400`. |
| **VAL-05** | **High** | **Legacy Payment Webhook Allowed Missing `amount` on `outcome: 'success'`** | `POST /api/webhooks/payment` only checked `amount` when `req.body?.amount !== undefined`. | Required finite positive `amount === order.grandTotal` whenever `outcome === 'success'`. Verified: `noAmt=400`. |
| **VAL-06** | **Medium** | **Pre-Account Takeover on Google Login** | Unverified local password/session persisted if a victim later verified the email via Google Sign-In. | Rotate `passwordHash` and call `invalidateUserSessions(user.id)` when transitioning `emailVerified: false → true`. |
| **VAL-07** | **Medium** | **`verifyIdToken` Rejection Errors Fell Through to `accounts:lookup`** | `catch` swallowed all errors, letting definitively rejected/revoked/expired tokens trigger secondary lookup. | Return `null` immediately on `auth/argument-error`, `auth/id-token-expired`, `auth/id-token-revoked`, `auth/invalid-id-token`, `auth/user-disabled`. |
| **VAL-08** | **Medium** | **Fire-and-Forget Firestore Deletes on Serverless + Missing Bounds** | `DELETE /api/account/addresses/:id` and `DELETE /api/reviews/:id` used `void deleteFirestoreDocumentAsync(...)` (could freeze before completion on Vercel). `POST/PATCH /api/author/books` lacked `Number.isFinite`/upper bounds; `/api/account/orders/link` lacked rate limiting. | Made both `DELETE` routes `async` + `await` (returning `503` on Firestore failure); added `Number.isFinite` and upper bounds on `price`/`pageCount`/`stock`; added `order_link` rate limit. |
| **VAL-09** | **Medium** | **Role Change Did Not Revoke Sessions or Block Admin Self-Demotion** | `PATCH /api/admin/users/:id/role` allowed admins to demote themselves and kept stale sessions active across role changes. | Blocked `targetUser.id === admin.id` (`400`) and called `invalidateUserSessions(targetUser.id)` whenever role changes. Verified: `revoked=401`, `selfDem=400`. |
| **VAL-10** | **Low** | **Hardcoded Seed Order `guestAccessToken` & Query-String Fallback** | `server.ts:636` hardcoded `'gtok-seed-1041-akath-verified-token'`; `verifyOrderCallerOwnership()` still accepted `req.query.guestAccessToken`. | Replaced seed token with `gtok-${generateOpaqueToken(20)}` and dropped query-string fallback (header `X-Guest-Access-Token` or body only). Verified: `queryTok=403`, `headerTok=200`. |

### Batch A — Independent Final Review Fixes (Pass 3)

| ID | Severity | Finding | Fix Applied & Verification |
|---|---|---|---|
| **FIN-01** | **High** | **Unverified `phone` assignment + `unshift` → Phone-login hijack & guest-order theft** | Added `phoneVerified?: boolean` on `PublicUserProfile` & `toPublicUserProfile`. Rejected duplicate phones (`409 PHONE_ALREADY_IN_USE`) and reset `phoneVerified = false` in `PATCH /api/account/profile` and guarded `mergeCloudBundleIntoServer` (+ address phone/PIN/count bounds). Restricted `otp/verify` & `phone-firebase` user matching and `linkGuestOrdersForUser` phone linking strictly to `phoneVerified === true`. Verified in Test 10 (`pVer=false hijack=409`). |
| **FIN-02** | **High** | **OTP fail-open on Firestore error** | `otp/request` now returns `503 OTP_STORE_UNAVAILABLE` if Firestore write fails; `otp/verify` returns `503 OTP_STORE_UNAVAILABLE` instead of silently falling back to in-memory `phoneOtpStore`. |
| **FIN-03** | **Medium** | **`vercel.json` CSP blocked Firebase Phone reCAPTCHA** | Added `https://www.google.com` to `script-src` and Cashfree checkout origins to `form-action`. |
| **FIN-04** | **Medium** | **Premature Cashfree webhook replay lockout** | Added deferred replay helpers (`recordReplay: false`, `hasProcessedCashfreeWebhookEvent`, `markCashfreeWebhookEventProcessed`, `releaseCashfreeWebhookEventAsync`). Replay key claimed only after signature, order, amount, currency & state checks pass, and released on `503` persistence error. Verified: `cf404=404/404`. |
| **FIN-05** | **Medium** | **Cashfree webhook & reconcile lacked `cancelled`/`refunded` guard** | Both endpoints now reject late success updates on cancelled/refunded orders with `400 INVALID_ORDER_STATE`. Verified: `late=400/INVALID_ORDER_STATE`. |
| **FIN-06** | **Medium** | **Client Firestore sync regressions vs hardened rules** | `buildOrderPayload` forces integer `subtotal`/`shippingCost`/`grandTotal` sum and `paymentStatus: 'pending'` on `isCreate`; `syncUserProfileToCloud` prefers verified `currentUser.email` and preserves immutable `emailVerified`/`phoneVerified` on owner updates; `cancelOrderInCloud` skips `shipped`/`delivered`/`cancelled`. Verified in Vitest (`buildOrderPayload` test). |
| **FIN-07** | **Medium** | **Reader review Delete button hidden regression** | `toPublicReview(review, viewerUserId?)` emits `isOwner` (still omitting `userId`) on `GET /api/books/:bookId/reviews`; `BooksAndStoreView.tsx` checks `rev.isOwner` alongside local optimistic `rev.userId` and `admin`. Verified: `ownA=true ownB=true noUid=true`. |
| **FIN-08** | **Medium** | **Dead checkout simulation buttons & wrong newsletter path** | Gated legacy `"Complete Verified Payment"` / `"Simulate Payment Failure"` buttons in `CommerceAndPolicyViews.tsx` behind `import.meta.env.DEV` (verified absent from production `dist/assets/`). Fixed both `Footer.tsx:152` and `Footer.tsx:332` (`/api/newsletter` → `/api/newsletter/subscribe`). |
| **FIN-09** | **Medium** | **Admin CMS bounds, enum & audit gaps** | Added finite/upper bounds on `POST/PATCH /api/admin/books` (`publicationStatus` enum allowlist on `PATCH`), `250`-row cap + bounds + `availability`/ledger (`'adjustment'`) + CSPRNG IDs + audit log on `import-csv`, and `percentage <= 100` / bounds / duplicate `409` / audit log on `POST /api/admin/promotions`. Verified: `bookSt=400 promo=400/201/409 csv=400`. |

*(Remaining Low items noted by independent reviewer: `accounts:lookup` multi-provider fallback on transient cert errors; Firestore `releaseReservation()` not called on failure/cancel/expiry; `admin/notifications/:id/retry` cap/audit/full body; `migrate-to-firestore` dry-run persist & audit; `PHONE_LOGIN_DISABLED` oracle + dummy scrypt on login; `author-applications/:id/decision` `pending` check & session revocation; 7 `Math.random()` ID sites & 3 short/timestamp slugs; `schemas.ts:86-98` manuscript MIME drift vs rules; `tests/backend-services.test.ts:639-649` stale architectural assertion.)*

---

## 3. Phase 2 — Role-Based Authentication & Authorization Results (`validate-all-flows.mjs`)

All **9/9** end-to-end in-memory Express suite scenarios passed in `NODE_ENV=production VERCEL=1`:

| # | Scenario | Result | Evidence |
|---|---|---|---|
| 1 | Reader A signup with `role: 'admin'` + spoofed `Origin: https://evil-attacker.run.app` | **PASS** | `201`, forced `role=reader`, `verificationTokenPreview` absent, cookie `HttpOnly; Path=/; SameSite=Lax; Secure` (no `SameSite=None`). |
| 2 | Reader B signup, duplicate email, weak password | **PASS** | `regB=201`, `dup=409`, `weak=400`. |
| 3 | Reader A mass assignment (`role/isAdmin`), cross-account profile IDOR, Author/Admin/DB endpoints, role escalation | **PASS** | `role=reader`, `idor=403`, `auth=403`, `book=403`, `admin=403`, `db=403`, `esc=403`. |
| 4 | Address & Review cross-account IDOR + review `userId` omitted publicly | **PASS** | `addr=201/delB=403`, `rev=201/editB=403/delB=403`, `noUserId=true`. |
| 5 | Cookie CSRF protection on `logout` & `orders`; admin phone OTP block (`9270282932`) | **PASS** | `lo=403`, `ord=403`, `otpAdmin=403/PHONE_LOGIN_DISABLED`. |
| 6 | Admin bootstrap gate, login, dashboard redaction, self-suspend & self-demote block | **PASS** | `bad=403`, `good=201`, `dash=200`, `db=200`, `selfSusp=400`, `selfDem=400`, `ordRed=true` (no `guestAccessToken`), `subRed=true` (no `unsubscribeToken`). |
| 7 | Author A & B same-ms promotion (session revocation), draft privacy, cross-author IDOR, no self-publish, post-submit lock | **PASS** *(after VAL-01 fix)* | `revoked=401`, `selfPub=403`, `anonDraft=404`, `bDraft=404`, `bRev=404`, `bEdit=403`, `aDraft=200`, `submit=200`, `postEdit=403`, `admin=403`. |
| 8 | Order IDOR, query-param token rejection, payment forgery gate, legacy & Cashfree webhook checks, replay, downgrade block | **PASS** | `idor=403`, `qTok=403`, `hTok=200`, `direct=403`, `noAmt=400`, `badAmt=400`, `badOut=400`, `mis=400`, `cfConf=200/failed`, `cfNoC=400`, `cfZero=400`, `cfOk=200/success`, `cfRep=409`, `down=400`. |
| 9 | Newsletter token non-disclosure & CSRF-authenticated logout session revocation | **PASS** | `n1=201`, `n2=200` (no `subscriber`/`unsubscribeToken`/name), `lo=200`, `meAfter=false`, `profAfter=401`. |

*(Also checked previously: `POST /api/auth/phone-firebase` invalid token → `401 PHONE_IDENTITY_MISMATCH`; `POST /api/auth/google` invalid token → `401`; `POST /api/auth/forgot-password` with `x-test-mode` → no `resetTokenPreview`; `POST /api/auth/sandbox-persona` → `403`.)*

---

## 4. Phase 3 — Firebase Rules Verification

- **Tooling Blocker (Honestly Reported):** This environment has **no Java Runtime (`NO_JAVA`)**, **no `firebase` CLI**, and **no `@firebase/rules-unit-testing`**. Therefore, **Firebase Emulator execution was NOT possible** and rules **must NOT be deployed** until emulator tests pass in an environment with Java + Firebase CLI.
- **Static & Independent Line-by-Line Verification Completed:**
  - `npx eslint firestore.rules`: **0 errors**.
  - `tests/backend-services.test.ts` (20/20 passed, including `storage.rules` structural checks).
  - Full read of all 879 lines of `firestore.rules` confirmed: global default-deny, `isBoundUserEmail` RE2 phone binding, immutable `emailVerified`/`phoneVerified` on `/users` update, integer `grandTotal == subtotal + shippingCost` and `paymentStatus == 'pending'` on non-admin `/orders` create, blocked cancel on `shipped`/`delivered`/`cancelled`, immutable `/orders/{orderId}/payments` for non-admins, owner-only `manuscripts` attachment path + MIME enum + lock after `received`, review moderation preservation (`delete` only when `published` for non-admins), `isValidCoverImageUrl` / `isValidWhatsappFallbackUrl`, and `storage.rules` `create` vs `update, delete` split + regex filename guards.
- **Remaining Rules Limitations:**
  - CEL cannot iterate arbitrary-length arrays (boundary checks `[0]`/`[size()-1]` on `wishlistBookIds` and `cart_sessions.items`; all 6 slots on `authProviders`).
  - Hardcoded admin email still used in `storage.rules` and `isBootstrappedAdminEmail()` in `firestore.rules` (migrate to custom claims long-term).

---

## 5. Phase 4 — Dependency Vulnerability Remediation

**Result: Reduced from `7` vulnerabilities (5 High, 2 Moderate) to `0` vulnerabilities across 534 audited packages (`npm audit --json`).**

| Package | Before | After | Resolution | Exposure / Notes |
|---|---|---|---|---|
| `firebase` | `13.4.0` | `13.5.1` | Direct dependency bump (`package.json`) | Client SDK; minor bump cleanly verified with `tsc`, Vitest, and Vite build (`vendor-firebase` rebuilt cleanly). |
| `@grpc/grpc-js` | `1.9.16` (via `firebase` → `@firebase/firestore`) & `1.14.7` (via `@google-cloud/firestore`) | **`1.14.7`** (deduped) | `overrides` in `package.json` | Fixes `GHSA-m9gg-hp2v-232j` (CWE-295, CVSS 7.4) & `GHSA-f596-whhp-79r4` (CWE-550). Matches version already used by `@google-cloud/firestore@9.4.1`. |
| `ws` | `8.23.1` (via `@google/genai@3.7.0`) | **`8.23.4`** | `overrides` in `package.json` | Patch-level fix for 4 High DoS advisories (`GHSA-rx28-c24h-x234`, `GHSA-w7p6-25gg-jppr`, `GHSA-8862-65x6-997w`, `GHSA-25qv-j4h4-x525`). |
| `minimatch` | `11.0.10` (via `eslint`, `@firebase/eslint-plugin-security-rules`) | **`11.0.33`** | `overrides` in `package.json` | Patch-level fix for 5 Moderate/Low glob DoS & cache-poisoning advisories. |
| `@isaacs/nonrecursive-glob-match` | `1.1.0` (via `minimatch`) | **`1.1.15`** | `overrides` in `package.json` | Patch-level fix for `GHSA-69rp-mmxg-f33g`. |

*Install check:* `npm install --legacy-peer-deps` succeeded in 17s; `npm audit --json` reported `info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0`.  
*Note:* npm emitted a notice that 4 packages (`esbuild`, `fsevents`, `protobufjs`, `@firebase/util`) have install scripts not yet covered by `allowScripts`; this is unrelated to CVEs and normal under npm 11.

---

## 6. Phase 5 — Payment & Financial Integrity Verification

- **Frontend never trusted for payment status:** `POST /api/orders/:id/checkout-payment` is disabled in production (`403 SANDBOX_CHECKOUT_DISABLED`).
- **Cashfree production fail-closed:** `createCashfreeUpiSession` throws when `CASHFREE_CLIENT_ID` / `CASHFREE_CLIENT_SECRET` are absent in `NODE_ENV=production` (verified by Vitest).
- **Webhook signatures & replay protection:** Both legacy HMAC-SHA256 hex (`PAYMENT_WEBHOOK_SECRET`) and Cashfree Base64 HMAC (`CASHFREE_WEBHOOK_SECRET`) verified with constant-time compare, 5-minute timestamp window, SHA-256 payload replay key (resistant to mutable `x-webhook-event-id`), and distributed Firestore `create()` replay claiming (now fails closed with `503` on store errors).
- **Amount, currency & order binding:** Verified zero, missing, `NaN`, mismatched amount, missing currency, conflicting `PAYMENT_SUCCESS_WEBHOOK` + `FAILED` status, and cross-order `body.orderId` mismatches are all rejected.
- **No downgrade from paid to failed:** Admin `verify-payment` returns `400` when trying to downgrade an already `verified` order.
- **Live Cashfree sandbox transaction:** **NOT VERIFIED** — `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET`, and `CASHFREE_WEBHOOK_SECRET` are not yet configured in Vercel.

---

## 7. Phase 6 & 7 — Production Browser, Headers & Infrastructure Re-Check

Passive inspection of `https://akath-prakashan-one.vercel.app/` (`2027-01-02T16:48:44Z–16:49:10Z`, clean isolated browser context):
- **Confirmed still serving old commit `8cba7c5`** (`last-modified: Sat, 02 Jan 2027 16:33:36 GMT`, `age: 907`, `x-vercel-cache: HIT`).
- **Live findings still present until deploy:**
  - `GET /api/db/status` → `200` (exposes project ID, DB ID, credential source, masked admin email, counts, Firestore latency).
  - `/login` → still displays `Admin` tab.
  - `/api/bootstrap` → still includes `ownerUserId` on `books[0]` (~71 KB payload; remainder truncated by DevTools MCP).
  - HTML `/` → missing `CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`; `/api/*` → weak CSP (`'unsafe-eval'`, `frame-ancestors *`), missing `X-Frame-Options`.
- **Live safe controls verified:**
  - HSTS `max-age=63072000; includeSubDomains; preload` and HTTP `308` → HTTPS.
  - Source maps protected: `GET /assets/app-bundle.js.map` → `403` (`no-store`, `x-robots-tag: noindex`).
  - `/api/auth/me` → `no-store, no-cache, must-revalidate, private`, `pragma: no-cache`, zero `Set-Cookie` on unauthenticated load.
  - Console → zero errors/tokens/stack traces (only 1–2 unused preload warnings).
- **Tool Limitation:** `evaluate_script` is denied by a user permission rule, so live `localStorage`, `sessionStorage`, `IndexedDB`, `Cache Storage`, and `document.cookie` could not be inspected in the browser. Also, no authenticated production account session was tested.

---

## 8. Phase 8 — Regression Test Summary (Local Working Tree)

| Check | Result |
|---|---|
| `npm run lint` (`tsc --noEmit`) | **PASS** (0 errors) |
| `HOME=/tmp/akath-test-home npx vitest run` | **PASS** (**4/4 files, 42/42 tests** — includes **13** tests in `tests/security-regression.test.ts`) |
| `npx eslint firestore.rules` | **PASS** (0 errors) |
| `npm run build` (`vite build`) | **PASS** (988ms, `vendor-firebase` rebuilt with `firebase@13.5.1`) |
| `esbuild server.ts` (Vercel bundle) | **PASS** (`543.3kb`, 21ms; temporary file removed after suite) |
| `validate-all-flows.mjs` (Reader A/B/C, Author A/B, Admin, Auth, IDOR, CSRF, Payments, CMS) | **PASS (10/10 scenarios)** |
| `npm audit --json` | **PASS (0 vulnerabilities across 534 dependencies)** |
| Firebase Emulator rules tests | **NOT VERIFIED** (blocked: no Java runtime, no `firebase` CLI, no `@firebase/rules-unit-testing`) |
| Built asset source maps & secret scan | **PASS** (0 `.map` files in `dist/`; 0 private keys/secrets/dev hooks/dead checkout buttons in `dist/assets/` — only optional field names `devOtpPreview`/`resetTokenPreview` and documented owner email in `client-BHGKo-aR.js`) |

---

## 9. Phase 10 — Production Deployment Readiness Checklist

| # | Area | Classification | Evidence / Required Action |
|---|---|---|---|
| 1 | **Application Code** | **PASS** | `tsc`, Vite build, Vercel `esbuild`, 40/40 Vitest, 9/9 role/auth/payment tests pass locally; uncommitted changes need approval to commit/push. |
| 2 | **Authentication** | **PASS** *(minor follow-up)* | CRIT-01/03, pre-account takeover, admin phone OTP block, `verifyIdToken` error handling, CSRF, `SameSite=Lax; Secure`, session revocation all pass locally. Follow-up: drop `sessionStorage` token copy long-term & verify live Google/Phone login post-deploy. |
| 3 | **Authorization (RBAC / IDOR)** | **PASS** | All Reader/Author A/Author B/Admin boundaries verified in-memory (`VAL-01` same-ms `author-` IDOR fixed and re-tested). |
| 4 | **Database Rules (`firestore.rules`)** | **NOT VERIFIED** | Hardened locally (`eslint` 0 errors), **NOT emulator-tested** (no JDK / `firebase` CLI) and **NOT deployed to Firebase**. Run Rules Emulator suite before deploying! |
| 5 | **Storage Rules (`storage.rules`)** | **NOT VERIFIED** | Hardened locally (`create` vs `update, delete`, regexes), **NOT emulator-tested** and **NOT deployed to Firebase**. |
| 6 | **Payment Integration (Cashfree + Webhooks)** | **NEEDS CONFIGURATION** | Code fails closed cleanly and passes all synthetic webhook/replay/amount/conflict tests; **missing Vercel Cashfree env vars** and live sandbox E2E test not yet run. |
| 7 | **Environment Variables (Vercel)** | **NEEDS CONFIGURATION** | Missing: `PAYMENT_WEBHOOK_SECRET`, `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET`, `CASHFREE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, **`EMAIL_PROVIDER=resend`** (required for order/manuscript/author alert emails; defaults to `'outbox'`), `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`. (`APP_BASE_URL` added, awaits redeploy.) |
| 8 | **Third-Party Integrations & Billing** | **NEEDS CONFIGURATION** | Complete GCP India billing identity verification before **March 8, 2027** (`coral-cursor-8fx4d`); configure Firebase Web API key referrer restrictions; verify Resend/WhatsApp delivery. |
| 9 | **Dependency Vulnerabilities** | **PASS** | `npm audit --json`: **0 vulnerabilities** (`firebase@13.5.1`, `@grpc/grpc-js@1.14.7`, `ws@8.23.4`, `minimatch@11.0.33`, `@isaacs/nonrecursive-glob-match@1.1.15`). |
| 10 | **Production Monitoring & Live Re-check** | **FAIL (Current Live `8cba7c5`)** | Live site still serves old vulnerable commit `8cba7c5`; deploy pending + manual DevTools storage audit + uptime/error/webhook alerting needed. |

**Overall Verdict:** **GO for committing & deploying to staging/Vercel (do NOT deploy `firestore.rules`/`storage.rules` until emulator tests pass).** Still **NO-GO for live paid production orders** until: (1) changes are deployed to Vercel, (2) Firebase Rules pass emulator tests and are deployed, (3) production Cashfree/Resend (`EMAIL_PROVIDER=resend`)/WhatsApp/`PAYMENT_WEBHOOK_SECRET` secrets are configured and Cashfree JS SDK + sandbox E2E are verified, and (4) GCP billing verification is completed before **March 8, 2027**.
