# Akath Prakashan — Comprehensive Application Security Audit Report

**Target Platform:** Akath Prakashan (`https://akath-prakashan-one.vercel.app/`)  
**Repository:** `mivishvajeet/akath-prakashan`  
**Audit Date:** January 2, 2027  
**Baseline Deployed Commit:** `8cba7c5` (Production Vercel deployment observed during passive inspection)  
**Remediated Local State:** Uncommitted working tree (see [AKATH_SECURITY_REMEDIATION.md](file:///Users/mivishvajeet/antigravity/अकथ-प्रकाशन-(Akath-Prakashan)-—-स्वतंत्र-मराठी-साहित्य-आणि-प्रकाशन-मंच/AKATH_SECURITY_REMEDIATION.md))  
**Standards Referenced:** OWASP Top 10 (2021), OWASP API Security Top 10 (2023), OWASP ASVS, OWASP WSTG  

> [!IMPORTANT]
> **Scope & Evidence Notice:** All live checks against `https://akath-prakashan-one.vercel.app/` were passive and non-destructive. No real credentials, tokens, private keys, or user PII were extracted or printed in this report. Live production is **still serving commit `8cba7c5`** — none of the local remediations take effect until committed, pushed, deployed to Vercel, and Firebase Security Rules (`firestore.rules` and `storage.rules`) are separately deployed to Firebase.

---

## A. Executive Summary

The Akath Prakashan platform uses a React/Vite single-page frontend backed by an Express API running on Vercel serverless functions (`api/index.ts` → `server.bundle.mjs`), paired with Firebase Authentication, Cloud Firestore (keyless Vercel OIDC + Workload Identity Federation on the server; client SDK for user sync), and Firebase Cloud Storage.

**Initial Baseline Posture (Commit `8cba7c5`):** **High Risk (Unfit for Live Paid Production)**  
Four **Critical** vulnerabilities were confirmed through source inspection and authorization tracing:

1. **CRIT-01 — Phone Authentication Spoofing / Full Account Takeover (incl. Admin):** `POST /api/auth/phone-firebase` accepted any valid project Firebase ID token without checking `sign_in_provider === 'phone'`, matching the token's verified `phone_number` to `req.body.phone`, or enforcing `accountStatus === 'active'`. Because seeded admins share phone `9270282932` and a seeded author uses `9834227102`, any authenticated user knowing a target phone number could hijack that account.
2. **CRIT-02 — Production Payment Forgery:** `POST /api/orders/:id/checkout-payment` had no production gate and computed + verified its own server-side HMAC signature, allowing any order owner or guest-token holder to mark an unpaid order `verified` and deduct stock for ₹0.
3. **CRIT-03 — Forged `emailVerified` & Guest-Order Hijack:** `POST /api/auth/otp/verify` accepted an arbitrary user-supplied `email`, marked `emailVerified: true`, and linked unowned guest orders by unverified email; `POST /api/auth/google` hardcoded `emailVerified = true` and did not verify `sign_in_provider === 'google.com'`.
4. **CRIT-04 — Client-Authoritative Order Creation in Firestore Rules:** Non-admins could create `/orders/{orderId}` documents with `paymentStatus: 'success'`, `grandTotal: 0`, or forged fulfillment fields, and cancel already-`shipped` orders.

Additional **High** and **Medium** issues included missing HTML/static security headers in `vercel.json`, overly permissive `/api/*` CSP (`'unsafe-eval'`, `frame-ancestors *`), fail-open dev shortcuts (`x-test-mode`, unsigned JWT fallback, Cashfree `sandbox_simulated` in production), webhook replay/amount validation gaps, excessive data exposure in `/api/bootstrap`, `/api/orders/lookup`, and `/api/admin/dashboard`, SVG cover uploads, permanent `getDownloadURL()` tokens for private manuscripts, non-persisted Firestore deletions for reviews/addresses, and stale auth-store caching across warm serverless instances.

**Post-Remediation Local State:** All 4 Critical findings and the majority of High/Medium code findings have been patched locally and verified via TypeScript checks, 38/38 Vitest tests (including 9 new security regression tests), `eslint firestore.rules`, clean Vite + Vercel `esbuild` builds, and 13/13 in-memory production-mode Express route checks. **Deployment to Vercel and Firebase Rules, credential provisioning, controlled dependency upgrades, and an authenticated runtime browser storage audit remain open.**

---

## B. Attack Surface Inventory

### Architecture & Trust Boundaries

```mermaid
flowchart LR
  Browser["Browser (Reader / Author / Admin)"] -->|"HTTPS + Same-Origin Cookie / Bearer + X-CSRF-Token"| Vercel["Vercel Edge & Static SPA (dist/)"]
  Browser -->|"Firebase Web SDK (Public API Key)"| FBAuth["Firebase Authentication (Google / Phone)"]
  Browser -->|"Client SDK (Enforced by firestore.rules / storage.rules)"| Firestore["Cloud Firestore & Storage"]
  Vercel -->|"/api/* rewrite → api/index.ts"| Express["Express Serverless API (server.ts)"]
  Express -->|"RS256 verifyIdToken / Identity Toolkit"| FBAuth
  Express -->|"Keyless OIDC + WIF (@google-cloud/firestore)"| Firestore
  Express -.->|"HTTPS + HMAC Webhooks (env vars not set yet)"| Cashfree["Cashfree UPI Gateway"]
  Express -.->|"HTTPS API (env vars not set yet)"| Msg["Resend Email / WhatsApp Cloud API"]
```

**Primary Trust Boundaries:**
1. **Browser ↔ Vercel/Express API:** Untrusted client input, cookies, bearer tokens, CSRF headers, `Origin`, and query strings.
2. **Browser ↔ Firebase Client SDK (Firestore / Storage):** Enforced exclusively by `firestore.rules` and `storage.rules` — never by React UI guards.
3. **Express API ↔ External Providers (Firebase Auth, Cashfree, Resend, WhatsApp):** Verified cryptographic ID tokens and HMAC-SHA256 webhook signatures with replay protection.
4. **Static Hosting Adapter Boundary:** Client-side mock adapter (`src/utils/githubPagesAdapter.ts`) must never activate on live backend domains.

### Frontend Routes (`src/App.tsx`)
- **Public:** `/`, `/books`, `/books/:slug`, `/authors`, `/authors/:slug`, `/vachankatta`, `/vachankatta/:slug`, `/about`, `/submit-manuscript`, `/contact`, `/cart`, `/checkout`, `/track-order`, `/shipping-returns`, `/privacy`, `/terms`, `/policies`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`
- **Reader / Author Authenticated:** `/account`, `/author`, `/author/dashboard`, `/author-portal`
- **Private Admin (Stealth in Local Working Tree):** `/admin*` (returns generic 404 without loading admin chunk for non-admins; `noindex, nofollow`). Legacy `/audit` route removed locally (still live on `8cba7c5`).

### Backend API Endpoint Inventory (`server.ts`, 87 active routes after removing duplicate `POST /api/admin/inventory/adjust`)

| Group | Key Endpoints | Auth / Guard |
|---|---|---|
| Health & DB | `GET /api/health`, `GET /api/db/status`, `POST /api/admin/migrate-to-firestore` | `/api/health` public minimal; `/api/db/status` & migrate require `admin:dashboard` (local fix) |
| Authentication | `GET /api/auth/me`, `POST /api/auth/register`, `verify-email`, `resend-verification`, `login`, `logout`, `forgot-password`, `reset-password`, `provision-admin`, `sandbox-persona`, `google`, `otp/request`, `otp/verify`, `phone-firebase`, `cloud-sync` | Rate-limited; `sandbox-persona` gated off unless non-prod + `ENABLE_DEV_AUTH_SHORTCUTS=true`; `provision-admin` requires bootstrap token |
| Public Catalog & Content | `GET /api/bootstrap`, `GET /api/search`, `GET /api/books/:id`, `POST /api/excerpts/:id/react`, `GET /api/books/:bookId/reviews`, `GET /api/manuscripts/track/:refCode`, `POST /api/manuscripts`, `POST /api/newsletter/subscribe`, `POST /api/contact`, `POST /api/analytics/event` | Public (draft books return `404`; moderation/internal fields stripped locally) |
| Reader Account | `GET/PATCH /api/account/profile`, `GET/POST/DELETE /api/account/addresses`, `GET /api/account/orders`, `POST /api/account/orders/:id/link`, `POST /api/account/wishlist`, `POST/DELETE /api/account/reading-list`, `POST /api/account/change-password`, `GET /api/account/sessions`, `DELETE /api/account/sessions/:id`, `POST/GET /api/account/author-application`, `POST/PATCH/DELETE /api/reviews` | `requirePermission(...)` + ownership checks + CSRF on cookie mutations |
| Author Portal | `GET /api/author/dashboard`, `PATCH /api/author/profile`, `POST/PATCH /api/author/books`, `POST /api/author/books/:id/cover`, `POST /api/author/books/:id/submit-review` | `requirePermission('author:*')` + `canAuthorModifyBook` (draft / revision_requested only) |
| Commerce & Payments | `POST /api/cart/quote`, `POST /api/orders`, `GET /api/orders/lookup`, `POST /api/webhooks/payment`, `POST /api/payments/create`, `GET /api/payments/:orderId/status`, `POST /api/payments/webhook/cashfree`, `POST /api/payments/:orderId/reconcile`, `POST /api/orders/:id/verify-payment`, `POST /api/orders/:id/checkout-payment` | Ownership/guest token or HMAC signature; `checkout-payment` disabled in prod (`403`) |
| Admin Console | `GET /api/admin/dashboard`, `GET /api/admin/users`, `PATCH /api/admin/users/:id/status`, `PATCH /api/admin/author-applications/:id`, `POST /api/admin/books`, `PATCH /api/admin/books/:id/moderation`, `PATCH /api/admin/books/:id/inventory`, `POST /api/admin/inventory/adjust`, `POST /api/admin/articles`, `PATCH /api/admin/articles/:id/workflow`, `PATCH /api/admin/orders/:id/status`, `POST /api/admin/orders/:id/verify-payment`, `PATCH /api/admin/manuscripts/:id/status`, `PATCH /api/admin/reviews/:id/status`, `GET /api/admin/audit-logs`, plus media/promotions/backups/CSV routes | `requirePermission('admin:*')` + CSRF on cookie mutations |

### Data Stores
- **Cloud Firestore** (`coral-cursor-8fx4d`, DB `ai-studio-akathprakashan-d885a1fd-1951-4f15-bdee-2d07b6d9f5bb`): 26+ collections (`users`, `sessions`, `tokens`, `addresses`, `orders`, `books`, `articles`, `authors`, `excerpts`, `reading_lists`, `reviews`, `author_applications`, `manuscripts`, `inquiries`, `subscribers`, `promotions`, `site_config`, `audit_logs`, `admin_notifications`, `notifications`, `cashfree_payments`, `inventory_transactions`, `inventory_movements`, `media_assets`, `analytics_events`, `cms_backups`, `phone_otp_challenges`, `auth_rate_limits`, `webhook_replay_events`).
- **Firebase Cloud Storage:** `/manuscripts/{uid}/{refCode}/{fileName}` and `/covers/{bookId}/{fileName}`.
- **Local Dev Snapshots (untracked `.aistudio/`):** `akath-auth-db.json`, `server-bootstrap-token.txt` (`0600`).

---

## C. Browser Information Exposure Report

Passive inspection of `https://akath-prakashan-one.vercel.app/` (commit `8cba7c5`) via Chrome DevTools MCP:

| Tab / Surface | Observed Content | Classification | Assessment |
|---|---|---|---|
| **Sources / Bundles** | Public Firebase client config (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `appId`, `firestoreDatabaseId`) in `client-*.js` | Legitimate Public Config (Informational) | Designed by Firebase to be public; real security depends on `firestore.rules`, `storage.rules`, and Firebase Auth domain restrictions. |
| **Sources / Bundles** | Bootstrapped admin email (`vishudhawle11111@gmail.com`) in `src/firebase/client.ts` → `client-*.js` | Medium (Privacy / Targeted Recon) | Identifies owner account email publicly in frontend bundle. Move to custom claims or server-only role resolution in a future refactor. |
| **Sources / Maps** | `/assets/app-bundle.js.map` and `/assets/client-DSSx-zrM.js.map` returned HTTP `403` (`no-store`, `x-robots-tag: noindex`); `dist/` contains zero `.map` files | Safe | Production source maps are not exposed. |
| **Sources / UI Leftovers (Live `8cba7c5`)** | `/login` Admin tab, `/admin` demo button, `/audit` route, `/api/db/status` public config, `/submit-manuscript` `"Try Sample: AK-MS-101"`, `/track-order` prefilled `AK-2026-1041` / `9823011223`, WhatsApp URL leftover test string (`Name: hi / I am a: Author / edw`) | Low–Medium | Demo/debug leftovers removed in local working tree (redeploy required). |
| **Network** | `/api/auth/me` returned `Cache-Control: no-store, no-cache, must-revalidate, private`, `Pragma: no-cache`; `Origin: https://evil-attacker.example` returned no `Access-Control-Allow-Origin` | Safe | Private API responses are non-cacheable and CORS does not reflect arbitrary origins. |
| **Network (Live `8cba7c5`)** | `GET /api/bootstrap` exposed `PHASE_0_AUDIT_REPORT`, `ownerUserId`, `moderationFeedback`, `siteConfig.updatedBy`/`history`, and review `userId`; `GET /api/payments/:orderId/status` passed `guestAccessToken` in query string | Medium | Remediated locally; query token moved to `X-Guest-Access-Token` header. |
| **Storage / Cookies** | `sessionStorage` stores `akath_session_token_v1` and `akath_csrf_token_v1` (`src/utils/authSession.ts`); session cookie uses `HttpOnly; Path=/; SameSite=Lax; Secure` in production | Medium (Design Tradeoff) | Keeping bearer token in `sessionStorage` increases XSS blast radius compared to cookie-only `HttpOnly` auth. **Runtime Limitation:** Chrome DevTools MCP blocked `evaluate_script` via permission rule, so live `localStorage`, `sessionStorage`, `IndexedDB`, and authenticated cookie inspection could not be dumped directly in the browser. |
| **Console** | Unused preload warnings (`heritage-tram.avif`, `scholar-juice-cover-640w.avif`); `handleFirestoreError` in `src/firebase/client.ts` previously logged full user PII on errors | Low / Medium | `handleFirestoreError` PII logging remediated locally. Preload hints remain a minor performance warning. |

---

## D. Authentication and Authorization Report

### Permission Matrix (Verified Against Server Routes & RBAC Helpers)

| Functionality | Guest | Reader | Author | Admin |
|---|---|---|---|---|
| Browse published books / excerpts / reviews | Allowed | Allowed | Allowed | Allowed |
| View unpublished draft book or its reviews | Denied (`404` local) | Denied (`404` local) | Own only | Allowed |
| Reader profile, wishlist, addresses, own orders | Denied (`401`) | Own only | Own only | Allowed (admin routes) |
| Author dashboard & royalty view | Denied (`401`) | Denied (`403`) | Allowed | Allowed |
| Create book draft | Denied (`401`) | Denied (`403`) | Allowed (requires `linkedAuthorId`, local fix) | Allowed |
| Edit own draft / `revision_requested` book | Denied (`401`) | Denied (`403`) | Allowed | Allowed |
| Edit own `submitted_for_review` / `approved` / `published` book | Denied | Denied | Denied (local fix) | Allowed |
| Edit / delete another author's book or review | Denied | Denied (`403`) | Denied (`403`) | Allowed |
| Access `/api/admin/*` or `/api/db/status` | Denied (`401`) | Denied (`403`) | Denied (`403`) | Allowed |
| Modify own `role`, `emailVerified`, `phoneVerified` | Denied | Denied (Firestore rules hardened) | Denied | Admin SDK / Admin only |

### Authentication Findings Summary
- **Phone Firebase takeover (`CRIT-01`)** — fixed locally.
- **Unverified email flag spoofing & guest-order linking (`CRIT-03`)** — fixed locally.
- **Non-atomic OTP attempt counter (`HIGH`)** — fixed locally with Firestore transaction (`consumePhoneOtpAttemptInFirestoreAsync`).
- **Session revocation / role-change lag across serverless instances (`HIGH`)** — fixed locally by refreshing auth stores on `/api/admin/*`, `/api/author/*`, `/api/account/*`, `/api/orders`, `/api/payments`.
- **Cookie `SameSite=None` downgrade via spoofed `Origin: *.run.app` (`HIGH`)** — fixed locally (host-only check or explicit `ALLOW_CROSS_SITE_COOKIES=true`).
- **Missing CSRF check on cookie mutations (`logout`, `orders`, `payments/create`, `payments/reconcile`, `cart/quote` savedCart mutation) (`HIGH`)** — fixed locally.
- **Password policy & enumeration:** `validatePasswordStrength` enforces 8–128 chars with upper/lower/number/special; `forgot-password` returns a uniform message (no account enumeration). Note: `resetTokenPreview` and `devOtpPreview` now require `NODE_ENV !== 'production' && ENABLE_DEV_AUTH_SHORTCUTS === 'true'`; `x-test-mode` header trigger removed.
- **Session storage model (Outstanding architectural item):** `authSession.ts` mirrors `sessionToken` into `sessionStorage` alongside the `HttpOnly` cookie for cross-tab/header bearer compatibility. Removing `sessionStorage` bearer storage (relying strictly on `HttpOnly` cookie + CSRF header) is recommended long-term to minimize XSS impact.
- **Seeded shared phone numbers (Outstanding data hygiene item):** Both seeded admin records share phone `9270282932` in source seed data; ensure real production admins use distinct verified numbers and never rely on shared phone OTP for admin auth.

---

## E. API and Database Report

### API Security Summary
- **Prototype pollution guard:** `stripDangerousPrototypeKeys` previously stopped at `depth > 8`; expanded locally to `WeakSet` cycle detection + depth cap `64`.
- **Global JSON error handler:** Previously missing; added locally to catch malformed JSON (`400`) and uncaught errors (`500`) without stack traces. (Note: login validation ran before body error on one malformed-body test path if `express.json` passed through — verified no stack trace leaked, returning HTTP `400`.)
- **Webhook & payment integrity:**
  - `POST /api/webhooks/payment`: Replay key switched from mutable unsigned `x-webhook-event-id` alone to SHA-256 of `${timestamp}.${rawPayload}`; explicit `'success' | 'failed'` outcome required; finite positive amount validated.
  - `POST /api/payments/webhook/cashfree`: Fixed `paidAmount > 0` bypass that previously skipped `0`, `NaN`, or missing amounts on `isSuccess` events.
  - `POST /api/payments/:orderId/reconcile`: Added finite positive INR amount validation and gated `simulateOutcome` behind both `ENABLE_DEV_AUTH_SHORTCUTS=true` and `ALLOW_SANDBOX_PAYMENT_SIMULATION=true` in non-production.
  - `POST /api/orders/:id/verify-payment`: Bound signed `body.orderId` to URL `:id` and required explicit `'success' | 'failed'` outcome.
  - `src/server/cashfreeService.ts`: Production now throws (fails closed) when Cashfree credentials are absent instead of falling back to `sandbox_simulated`.
- **Duplicate route removed:** Shadowed second `POST /api/admin/inventory/adjust` (`server.ts:7189`) deleted.
- **Enum allowlists & bounds:** Added on `PATCH /api/admin/orders/:id/status`, `PATCH /api/admin/books/:id/inventory` (`Number.isFinite`), `PATCH /api/admin/articles/:id/workflow`, and `PATCH /api/admin/manuscripts/:id/status`.
- **Outstanding API items:** `GET /api/manuscripts/track/:refCode` still uses sequential predictable IDs (returns no PII, only title/category/status); consider switching to unguessable reference codes or requiring email verification for manuscript tracking. `staffPermissions` is stored on `PublicUserProfile` and checked in `hasPermission` (ensure admin UI does not expose unintended permissions).

### Firestore & Storage Rules Audit
- **`firestore.rules` (Remediated by `firestore-rules-author`, `npx eslint firestore.rules`: 0 errors):**
  - Baseline scored **2/5** against security-rule audit checklist due to client-authoritative `/orders` create (`paymentStatus: 'success'`, `grandTotal: 0`, cancel after `shipped`), unbound `/users` email/verification flags, unchecked array entries beyond index `[0]`, create-vs-update bypass on editorial/admin fields, unvalidated `manuscripts.attachmentPath` ownership/MIME/URL schemes, and non-admin deletion of moderated reviews.
  - Hardened locally across all 6 categories (see [AKATH_SECURITY_REMEDIATION.md](file:///Users/mivishvajeet/antigravity/अकथ-प्रकाशन-(Akath-Prakashan)-—-स्वतंत्र-मराठी-साहित्य-आणि-प्रकाशन-मंच/AKATH_SECURITY_REMEDIATION.md)).
  - **Known Limitation:** Firestore Rules CEL cannot iterate arbitrary-length arrays; boundary checks (`[0]` and `[size()-1]`) are enforced in rules for `wishlistBookIds` and `cart_sessions.items` (`authProviders` checks all 6 slots), while server-side validation remains authoritative. Also, `firebase` CLI was not installed locally, so Rules Emulator testing and `firebase deploy --only firestore:rules --dry-run` have **not** yet been run.
- **`storage.rules` (Remediated locally):**
  - Split `allow write:` into `allow create:` and `allow update, delete:` (non-admins can only `create` their own manuscript attachment and cannot overwrite or delete submitted files).
  - Added strict regex allowlists for `refCode`, `bookId`, and `fileName` (blocking `..` traversal and dangerous double extensions) plus extension checks matching MIME types.
  - **Known Limitation:** `isAdmin()` in `storage.rules` relies on the hardcoded verified admin email (no delegated `/admins/{uid}` check since Storage Rules cannot query Firestore directly without custom claims).
- **Firestore Deletion Sync (`H6`):** `DELETE /api/account/addresses/:id` and `DELETE /api/reviews/:id` now call `deleteFirestoreDocumentAsync(...)` so deleted records do not resurrect after restart/hydration.

---

## F. Secrets Exposure Report

| Location | Finding | Classification | Value Printed? | Action |
|---|---|---|---|---|
| `firebase-applet-config.json` / `dist/assets/client-*.js` | Firebase Web API key & project/DB identifiers | Public Client Config (Low) | No | Ensure API key HTTP referrer restrictions & authorized domains are set in GCP/Firebase Console. |
| `src/firebase/client.ts` / `dist/assets/client-*.js` | Hardcoded owner admin email | Privacy / Recon (Medium) | No (redacted context: known owner email already noted in config) | Long-term: replace hardcoded email with Firebase custom claims / server-only role check. |
| `.env` | Untracked; contains only key name `GEMINI_API_KEY` | Safe (Local only) | No | Keep untracked; rotate if ever shared. |
| `.aistudio/` | Untracked; local snapshot + bootstrap token (`0600`) | Safe (Local only) | No | Keep untracked; historical commits `a31ca3c`/`76f8f0f` removed older `.aistudio` backups. |
| `dist/assets/*` | Pattern scan for private keys, `ghp_`, `sk_live_`, `re_` (20+ chars), `PAYMENT_WEBHOOK_SECRET`, `CASHFREE_CLIENT_SECRET`, `x-test-mode`, `sandbox-login-` | Clean (0 secret matches) | N/A | Only `devOtpPreview` and `resetTokenPreview` optional property names exist in `AuthAndRoleViews` chunk; server strips them in prod. |
| Git History (`git log --all -G`) | Regex scan for `re_[A-Za-z0-9]{20,}` | Clean (0 matches) | N/A | Earlier `re_` substring hits were false positives from ordinary identifiers. |
| `tests/backend-services.test.ts` | Synthetic mock secret strings in unit tests | Low (Test fixture) | No | Acceptable synthetic values. |
| Vercel Production Env | **Missing:** `PAYMENT_WEBHOOK_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET`, `CASHFREE_WEBHOOK_SECRET` | Operational / Fail-Closed Risk | N/A | Server logs error and fails closed (`PAYMENT_WEBHOOK_SECRET` uses ephemeral random key; Cashfree throws in prod). Configure real production secrets in Vercel before launching paid checkout. |

---

## G. Security Headers Report

### Live Production Baseline (`https://akath-prakashan-one.vercel.app/`, Commit `8cba7c5`) vs Local Remediated Config

| Header / Control | Live HTML `/` (`8cba7c5`) | Live `/api/*` (`8cba7c5`) | Remediated Local (`vercel.json` + `server.ts`) | Status |
|---|---|---|---|---|
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` | Same (Vercel edge) | Same (Vercel edge) | Pass |
| HTTP → HTTPS Redirect | `308 Permanent Redirect` | `308 Permanent Redirect` | Same | Pass |
| `X-Powered-By` | Absent | Absent (`app.disable('x-powered-by')`) | Absent | Pass |
| `X-Content-Type-Options` | **Missing** | `nosniff` | `nosniff` (global via `vercel.json`) | Fixed locally |
| `Referrer-Policy` | **Missing** | `strict-origin-when-cross-origin` | `strict-origin-when-cross-origin` (global) | Fixed locally |
| `Permissions-Policy` | **Missing** | `camera=(), microphone=(), geolocation=(), payment=()` | Set globally via `vercel.json` | Fixed locally |
| `X-Frame-Options` | **Missing** | **Missing** | `DENY` (global + Express `/api/*`) | Fixed locally |
| `Content-Security-Policy` | **Missing** | Overly permissive (`'unsafe-eval'`, `https:`, `frame-ancestors *`) | HTML: restricted allowlist (`frame-ancestors 'none'`, `object-src 'none'`, no `'unsafe-eval'`; `'unsafe-inline'` retained temporarily for `index.html` boot/onload handlers). `/api/*`: `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` | Fixed locally (follow-up: remove `'unsafe-inline'`) |
| `Cache-Control` (private API) | N/A | `no-store, no-cache, must-revalidate, private` on `/api/auth/me` | Same + covers `/api/db/status` | Pass |
| `Access-Control-Allow-Origin` | `*` on static HTML/JS (Vercel default) | Not reflected for `evil-attacker.example` | API safe; static CORS review optional | Informational |

---

## H. Vulnerability Register

### Application Findings (Ranked by Severity)

| Vulnerability ID | Vulnerability | Severity | Location | Affected Component | Evidence | Impact | Exploitability | Recommended Fix | Verification |
|---|---|---|---|---|---|---|---|---|---|
| **CRIT-01** | Firebase Phone Auth spoofing & admin account takeover | **Critical** | `server.ts` (`POST /api/auth/phone-firebase`), `src/server/cloudPersistence.ts` | Backend / Auth | Endpoint accepted any project Firebase ID token without checking `sign_in_provider === 'phone'`, `phone_number === phone`, or `accountStatus === 'active'`. | Full takeover of any account with known phone (incl. seeded admin `9270282932` & author `9834227102`). | High — trivial once attacker obtains any valid project Firebase token. | Verify `signInProvider`/`providerIds` includes `'phone'`, bind exact 10-digit `phoneNumber === phone`, reject inactive accounts. | Fixed locally; invalid token probe returns `401 PHONE_IDENTITY_MISMATCH`. |
| **CRIT-02** | Production self-signed checkout payment forgery | **Critical** | `server.ts` (`POST /api/orders/:id/checkout-payment`) | Backend / Payments | No `NODE_ENV !== 'production'` gate; handler generated and verified its own HMAC using server secret. | Order owners/guest token holders could mark orders `verified` and deduct stock for ₹0. | High — callable directly on any created order. | Gate behind `NODE_ENV !== 'production' && ALLOW_SANDBOX_PAYMENT_SIMULATION === 'true'`; return `403` otherwise. | Fixed locally; prod-mode probe returns `403 SANDBOX_CHECKOUT_DISABLED`. |
| **CRIT-03** | Forged `emailVerified` & guest-order linking hijack | **Critical** | `server.ts` (`POST /api/auth/otp/verify`, `POST /api/auth/google`, `linkGuestOrdersForUser`) | Backend / Auth | OTP verify trusted `req.body.email` as `emailVerified: true` and linked orders by unverified email; Google login hardcoded `emailVerified = true` and skipped provider check. | Account linking hijacks and unauthorized access to guest order PII via unverified email claims. | High. | Set `emailVerified: false` on OTP emails; link orders by email only when `user.emailVerified === true`; require `emailVerified` + `google.com` provider on `/api/auth/google`. | Fixed locally; invalid/unverified Google token returns `401`. |
| **CRIT-04** | Client-authoritative `/orders` creation & post-ship cancel | **Critical** | `firestore.rules` (`/orders/{orderId}`) | Database Rules | Non-admins could create orders with `paymentStatus: 'success'`, `grandTotal: 0`, forged tracking fields, or cancel `shipped` orders. | Forged paid orders and fulfillment tampering directly via Firebase Client SDK. | High. | Require `paymentStatus == 'pending'`, integer `grandTotal == subtotal + shippingCost`, forbid fulfillment fields on create, block cancel once `shipped`/`delivered`/`cancelled`. | Fixed locally (`eslint` 0 errors, `vitest` 20/20); **pending Firebase deploy & emulator test**. |
| **HIGH-01** | Fail-open dev shortcuts & unsigned JWT fallback | **High** | `server.ts`, `src/server/cloudPersistence.ts`, `src/server/cashfreeService.ts`, `src/server/cmsStore.ts` | Backend / Auth / Payments | `x-test-mode` reset token preview, `sandbox-persona` enabled whenever `NODE_ENV !== 'production'`, unsigned JWT fallback in dev, Cashfree `sandbox_simulated` in prod, silent ephemeral webhook secret. | Misconfigured environments accept forged tokens, leak reset/OTP tokens, or simulate live payments. | Medium–High. | Require explicit `ENABLE_DEV_AUTH_SHORTCUTS=true` (and `ALLOW_SANDBOX_PAYMENT_SIMULATION=true`), remove unsigned JWT fallback completely, throw in prod without Cashfree creds, log error on missing webhook secret. | Fixed locally; verified via Vitest regression tests + route probes. |
| **HIGH-02** | Webhook replay, missing amount/currency, and order binding flaws | **High** | `src/server/cmsStore.ts`, `server.ts` | Backend / Payments | Mutable unsigned `x-webhook-event-id` keyed replay cache; Cashfree webhook skipped `paidAmount <= 0`/NaN; reconcile skipped amount/currency check; `verify-payment` didn't bind body `orderId` to `:id`; outcomes defaulted to `'success'`. | Replay attacks, ₹0/partial-payment acceptance, cross-order signature reuse. | Medium. | Hash `${timestamp}.${rawPayload}` for replay key; enforce finite positive INR amount match; bind `orderId`; require explicit `'success' | 'failed'`. | Fixed locally; replay regression test passes. |
| **HIGH-03** | Stale session revocation / roles on warm serverless instances | **High** | `server.ts` (Vercel hydration middleware) | Backend / Auth | Auth stores refreshed only on `/api/auth/*` or unknown tokens, not `/api/admin/*`, `/api/author/*`, `/api/account/*`, `/api/orders`, `/api/payments`. | Revoked sessions or demoted/suspended accounts could continue calling protected routes on warm instances. | Medium. | Refresh auth stores on protected prefixes as well. | Fixed locally; requires live multi-instance verification post-deploy. |
| **HIGH-04** | Missing CSRF checks on cookie mutations & `.run.app` `SameSite=None` downgrade | **High** | `server.ts`, `src/App.tsx`, `src/views/CommerceAndPolicyViews.tsx` | Backend / Frontend | `shouldUseCrossSiteCookie()` trusted arbitrary `Origin: *.run.app`; cookie mutations on `logout`, `orders`, `payments/create`, `reconcile`, and `cart/quote` lacked CSRF verification. | Cross-site request forgery against authenticated cookie sessions. | Medium. | Remove `origin.endsWith('.run.app')` check; add `enforceCsrfOnCookieMutation` and switch frontend callers to `authFetch`. | Fixed locally (`tsc` + build pass); verify live cookie flow post-deploy. |
| **HIGH-05** | Excessive data exposure across public & admin APIs | **High** | `server.ts` (`/api/bootstrap`, `/api/search`, `/api/books/:id`, `/api/books/:bookId/reviews`, `/api/orders/lookup`, `/api/admin/dashboard`, `/api/db/status`) | Backend / Privacy | Public endpoints exposed `PHASE_0_AUDIT_REPORT`, `ownerUserId`, `moderationFeedback`, `siteConfig.updatedBy`/`history`, review `userId`, draft existence (`403`), guest lookup PII/tracking/actor emails; admin dashboard returned raw `guestAccessToken`, `unsubscribeToken`, unmasked outbox PII; `/api/db/status` was public on `8cba7c5`. | Recon, draft enumeration, unnecessary PII disclosure, token theft. | High (trivial GET requests). | Strip internal fields, return `404` on drafts, redact lookup & admin dashboard tokens/contacts, lock `/api/db/status` to `admin:dashboard`. | Fixed locally; `/api/bootstrap`, `/api/orders/lookup`, `/api/db/status`, `/api/books/nonexistent-id` verified in-memory. |
| **HIGH-06** | Firestore rules identity claim & array validation gaps | **High** | `firestore.rules` (`/users`, `/cart_sessions`) | Database Rules | Missing `emailVerified`/`phoneVerified` claim binding and immutability on `/users`; arrays unchecked past index `[0]`. | Forged verified flags and malformed nested documents via client SDK. | Medium. | Bind claims on create, remove verification flags from owner update diff, validate array slots/boundaries. | Fixed locally (`eslint` 0 errors); **pending Firebase deploy & emulator test**. |
| **HIGH-07** | Deleted addresses & reviews resurrect from Firestore | **High** | `server.ts` (`DELETE /api/account/addresses/:id`, `DELETE /api/reviews/:id`), `src/server/cloudPersistence.ts` | Backend / Database | Delete handlers only spliced in-memory arrays. | Privacy/deletion integrity failure (deleted data reappears on restart/sync). | Low–Medium. | Add `deleteFirestoreDocumentAsync` and call on delete. | Fixed locally. |
| **HIGH-08** | Missing HTML/static security headers & permissive API CSP | **High** | `vercel.json`, `server.ts` | Infrastructure / Frontend | Production `/` lacked CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options`; `/api/*` allowed `'unsafe-eval'`, `https:`, `frame-ancestors *`. | Clickjacking, MIME sniffing, weakened XSS defense-in-depth. | Medium. | Add `headers` block in `vercel.json` and tighten `/api/*` CSP to `default-src 'none'; frame-ancestors 'none'`. | Fixed locally; `/api/health` verified in-memory; **verify HTML headers after Vercel deploy**. |
| **HIGH-09** | Permanent `getDownloadURL()` bearer URLs for private manuscripts | **High** | `src/firebase/client.ts` | Frontend / Storage | `uploadManuscriptAttachmentToStorage` called `getDownloadURL()` even though caller only stores `storagePath`. | Anyone obtaining a download URL gets permanent access bypassing `storage.rules`. | Medium. | Remove `getDownloadURL()` call for private manuscripts (return `downloadUrl: ''`). | Fixed locally. |
| **HIGH-10** | Wildcard `*.arthsankalp.com` static mock adapter activation | **High** | `src/utils/githubPagesAdapter.ts` | Frontend | Any subdomain under `arthsankalp.com` activated client-side mock admin & fake verified payments. | Accidental mock mode/bypass if live app hosted on `*.arthsankalp.com`. | Low–Medium. | Remove `*.arthsankalp.com` wildcard (restrict to `*.github.io` or explicit flags). | Fixed locally + unit test updated & passing. |
| **MED-01** | SVG cover uploads allowed | **Medium** | `src/auth/rbac.ts`, `src/views/AuthAndRoleViews.tsx` | Frontend / Backend | `.svg` / `image/svg+xml` allowed for book covers. | Stored XSS if uploaded SVG served inline. | Medium. | Remove `.svg` / `image/svg+xml` and block `.svg.`/`.xhtml.`/`.xml.` double extensions. | Fixed locally + regression test passing. |
| **MED-02** | `storage.rules` missing filename regex, extension checks & create/update split | **Medium** | `storage.rules` | Storage Rules | `allow write:` let users overwrite submitted manuscripts; no regex preventing traversal/double-extension with `text/plain`. | Overwrite/tampering of submitted manuscripts or mismatched file extensions. | Medium. | Split `create` vs `update, delete` (admin only); add strict slug/filename/extension regexes. | Fixed locally (`vitest` storage rules test passes); **pending Firebase deploy**. |
| **MED-03** | `handleFirestoreError` logs/throws full user PII | **Medium** | `src/firebase/client.ts` | Frontend / Privacy | Logged & threw `userId`, `email`, `phoneNumber`, `providerInfo`. | PII leakage into console logs / error reporters. | Low–Medium. | Redact to `{ error, operationType, path, isAuthenticated }`. | Fixed locally. |
| **MED-04** | Non-atomic OTP attempt counter | **Medium** | `server.ts`, `src/server/cloudPersistence.ts` | Backend / Auth | Read-increment-write outside transaction allowed concurrent OTP brute force past 5 attempts. | Weakens 6-digit OTP rate defense. | Medium. | Add `consumePhoneOtpAttemptInFirestoreAsync` using `db.runTransaction`. | Fixed locally. |
| **MED-05** | `canAuthorModifyBook` allowed edits during review / approval | **Medium** | `src/auth/rbac.ts` | Backend / RBAC | Only blocked `published`/`archived`. | Author could modify content after approval or during editorial review. | Medium. | Restrict strictly to `draft` and `revision_requested`. | Fixed locally + regression test passing. |
| **MED-06** | `POST /api/author/books` fell back to `'author-g-k-ainapure'` | **Medium** | `server.ts` | Backend / RBAC | Unlinked author defaulted to another real author's ID. | Attribution spoofing / cross-author draft linking. | Medium. | Require `user.linkedAuthorId` (else `403 AUTHOR_PROFILE_REQUIRED`). | Fixed locally. |
| **MED-07** | `sanitizeRedirectPath` missed tab/control characters | **Medium** | `src/auth/rbac.ts` | Frontend / Backend | Only blocked `\r` and `\n`. | Open-redirect parser differential risk (`/\t/evil`). | Low–Medium. | Reject `/[\x00-\x1f\x7f]/`. | Fixed locally + regression test passing. |
| **MED-08** | Missing enum validation, `Number.isFinite`, & shadowed duplicate route | **Medium** | `server.ts` | Backend / Admin | Admin status mutations lacked allowlists; `inventory/adjust` duplicated at line 7189. | Invalid state corruption / dead handler confusion. | Low. | Add strict allowlists, `Number.isFinite`, delete duplicate route. | Fixed locally. |
| **MED-09** | `stripDangerousPrototypeKeys` stopped at `depth > 8` | **Medium** | `server.ts` | Backend | Deeply nested payloads skipped prototype-key stripping. | Potential deep-object key poisoning. | Low. | Use `WeakSet` cycle guard + depth cap `64`. | Fixed locally. |
| **MED-10** | `authFetch` attached tokens to any URL origin; `guestAccessToken` in query string; PDF iframe missing `sandbox` | **Medium** | `src/utils/authSession.ts`, `src/views/CommerceAndPolicyViews.tsx`, `src/views/VachankattaView.tsx`, `src/utils/assetDiagnostics.ts` | Frontend | Cross-origin token leak risk, token logged in access logs/history, unsandboxed PDF frame, full URL logged in diagnostics. | Token leakage / framed document risk. | Low–Medium. | Restrict `authFetch` credentials/headers to same-origin `/api/`; use `X-Guest-Access-Token` header; add `sandbox="allow-same-origin"` + `referrerPolicy="no-referrer"`; strip query/hash in diagnostics. | Fixed locally + `authFetch` regression test passing. |
| **MED-11** | Hardcoded owner admin email in frontend bundle & `storage.rules` | **Medium** | `src/firebase/client.ts`, `firestore.rules`, `storage.rules` | Auth / Privacy | Admin email visible in `dist/assets/client-*.js`. | Targeted phishing/recon against owner account. | Low. | Migrate to Firebase Auth custom claims (`admin: true`) in a planned refactor. | **Open (documented).** |
| **MED-12** | `sessionToken` stored in `sessionStorage` alongside `HttpOnly` cookie | **Medium** | `src/utils/authSession.ts` | Frontend / Auth | JS-accessible token copy exists in `sessionStorage`. | Increases XSS blast radius. | Low (requires XSS). | Transition to cookie-only `HttpOnly` + CSRF token. | **Open (documented).** |
| **LOW-01** | Leftover demo/test UI & local snapshot permissions | **Low** | `src/views/PublishingHouseViews.tsx`, `CommerceAndPolicyViews.tsx`, `src/data/seedData.ts`, `cloudPersistence.ts`, `cmsStore.ts`, `firestoreMigration.ts` | Frontend / Ops | `AK-MS-101` button, prefilled `AK-2026-1041`/`9823011223`, WhatsApp test string, snapshot writes without `mode: 0o600`. | Unprofessional leftovers / overly permissive local snapshot files. | Low. | Removed leftovers and added `mode: 0o600` to local JSON writes. | Fixed locally. |
| **LOW-02** | Predictable manuscript ref codes & missing global error handler | **Low** | `server.ts` | Backend | Sequential `AK-MS-*` tracking; unhandled malformed JSON stack risk. | Enumeration of non-PII manuscript status; verbose errors. | Low. | Global JSON error handler added locally. Randomize future ref codes in a follow-up. | Error handler fixed locally; ref codes **open**. |
| **INFO-01** | Static asset `Access-Control-Allow-Origin: *`, inline `index.html` script, unused preload warnings | **Informational** | `index.html`, Vercel CDN | Frontend / Perf | Requires `'unsafe-inline'` in HTML `script-src` CSP until boot script is externalized. | Prevents strict nonce/hash CSP today. | Low. | Move inline fallback/font-onload handlers to external JS + remove unused preloads. | **Open (documented).** |

### Dependency & Supply-Chain Register (`npm audit`, Baseline vs Remediated)

> **Post-Audit Update (Jan 2, 2027):** All 7 historical CVEs listed below were subsequently **remediated to 0 vulnerabilities** (`npm audit --json`: `0 critical, 0 high, 0 moderate, 0 low` across 534 packages) by upgrading `firebase` `13.4.0 → 13.5.1` and adding compatible `overrides` in `package.json` (`@grpc/grpc-js: 1.14.7`, `ws: 8.23.4`, `minimatch: 11.0.33`, `@isaacs/nonrecursive-glob-match: 1.1.15`). See [AKATH_POST_AUDIT_VALIDATION.md](file:///Users/mivishvajeet/antigravity/अकथ-प्रकाशन-(Akath-Prakashan)-—-स्वतंत्र-मराठी-साहित्य-आणि-प्रकाशन-मंच/AKATH_POST_AUDIT_VALIDATION.md) for verification details and new post-audit findings (`VAL-01` through `VAL-10`).

*Historical Baseline Snapshot (`npm audit`, 544 packages before remediation — 0 critical, 5 high, 2 moderate):*

| Package | Severity | Direct? | Advisories / CWE | Affected Range | Risk Context & Recommendation |
|---|---|---|---|---|---|
| `@grpc/grpc-js` | **High** | No (via `firebase` → `@firebase/firestore`) | `GHSA-m9gg-hp2v-232j` (CWE-295, CVSS 7.4), `GHSA-f596-whhp-79r4` (CWE-550, CVSS 3.7) | `<=1.13.6` | Used by Firestore Node transport. Schedule controlled upgrade of `firebase` / `@firebase/firestore` and re-run Vitest + live Firestore smoke tests. |
| `@firebase/firestore` / `@firebase/firestore-compat` / `firebase` | **High** | `firebase` is Direct | Transitive via `@grpc/grpc-js` | `firebase <=13.4.0` | Upgrade `firebase` in a dedicated PR after verifying compatibility with `api/index.ts` and `@google-cloud/firestore`. |
| `ws` | **High** | No | `GHSA-rx28-c24h-x234` (CWE-400/770), `GHSA-w7p6-25gg-jppr` (CWE-476), `GHSA-8862-65x6-997w` (CWE-409), `GHSA-25qv-j4h4-x525` (CWE-400/407) (CVSS 7.5 each) | `8.0.0 – 8.23.3` | WebSocket DoS risks (dev/transitive transport). Check `npm ls ws` and upgrade via lockfile refresh / overrides `>=8.23.4`, testing Vite HMR & dev server. |
| `minimatch` | **Moderate** | No | `GHSA-p9q2-3w37-w9wr` (CWE-407), `GHSA-69rp-mmxg-f33g` (CWE-770), `GHSA-x3pc-7mcg-p4r2` (CWE-400/770), `GHSA-49wm-jrhm-7jr8` (CWE-1289), `GHSA-2mvf-44v5-7m6v` (CWE-1321) | `11.0.0 – 11.0.24` | Build/tooling glob DoS / cache poisoning. Upgrade to `>=11.0.25` in controlled tooling update. |
| `@isaacs/nonrecursive-glob-match` | **Moderate** | No | `GHSA-69rp-mmxg-f33g` (CWE-770) | `1.0.1 – 1.1.10` | Transitive glob matcher memory retention. Resolves alongside `minimatch` update. |

---

## I. Remediation Roadmap

### Immediate (Before Next Public Launch / Paid Orders)
1. **Commit, push, and deploy** the verified local working tree to Vercel (`akath-prakashan-one.vercel.app`) — also activates `APP_BASE_URL` already added on Vercel.
2. **Deploy updated Firebase Security Rules:** Run Rules Emulator tests and `firebase deploy --only firestore:rules,storage:rules` (not yet deployed because `firebase` CLI is absent here).
3. **Configure Production Environment Secrets on Vercel:** `PAYMENT_WEBHOOK_SECRET`, `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET`, `CASHFREE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`.
4. **GCP Billing Identity Verification:** Complete mandatory India billing verification before **March 8, 2027** to prevent Firestore suspension (`coral-cursor-8fx4d`).
5. **Re-verify live production headers & auth flows** with dedicated synthetic Reader & Author test accounts after deploy, plus an authenticated storage inspection (bypassing the `evaluate_script` tool restriction via manual DevTools).

### Short-Term (1–4 Weeks)
1. Perform **controlled dependency upgrades** for `firebase`/`@grpc/grpc-js`, `ws >= 8.23.4`, and `minimatch >= 11.0.25` on a branch; run full build + regression suite + live smoke tests.
2. Remove inline `<script>` / `onload` / `onerror` handlers from `index.html` and tighten HTML `Content-Security-Policy` (remove `'unsafe-inline'` from `script-src`).
3. Ensure real admin accounts never share a phone number with seeded records; replace predictable `AK-MS-*` tracking codes with random tokens.
4. Set HTTP referrer restrictions & authorized domains on the public Firebase Web API key in GCP/Firebase Console.

### Long-Term (1–3 Months)
1. Migrate hardcoded admin email checks (`src/firebase/client.ts`, `firestore.rules`, `storage.rules`) to **Firebase Auth custom claims** (`admin: true`).
2. Drop `sessionStorage` bearer token mirroring (`src/utils/authSession.ts`) in favor of `HttpOnly`-cookie-only session auth + CSRF header.
3. Add CI security checks (GitHub Dependabot, secret scanning, `eslint firestore.rules`, Vitest security suite, and Rules Emulator tests on every PR).

---

## J. Final Security Scorecard (Evidence-Based)

> Scores reflect verified evidence only — **no inflated grades**. "Remediated (Local)" applies only to the local uncommitted working tree and is **not yet active in live production (`8cba7c5`)**.

| Domain | Baseline (Live `8cba7c5`) | Local Working Tree (Post-Fix) | Key Basis / Remaining Gap |
|---|---|---|---|
| **Authentication** | **Poor (High Risk)** | **Improved — Needs Live Verification** | CRIT-01/CRIT-03, unsigned JWT fallback, atomic OTP attempts, and `x-test-mode` fixed locally. Open: `sessionStorage` token copy, shared seeded admin phone, live E2E test pending. |
| **Authorization / RBAC** | **Poor (Critical Risk)** | **Strong (Pending Rules Deploy)** | Server RBAC + ownership fixes, draft `404`s, `canAuthorModifyBook`, `authorId` fallback, and `firestore.rules`/`storage.rules` hardened locally. Open: deploy rules to Firebase + emulator tests. |
| **Data Privacy** | **Fair–Poor** | **Good (Minor Open Items)** | `/api/db/status`, `/api/bootstrap`, `/api/orders/lookup`, `/api/admin/dashboard`, `handleFirestoreError`, and `getDownloadURL()` remediated locally. Open: owner email in client bundle, runtime storage dump blocked by tool rule. |
| **API Security** | **Poor (Critical Risk)** | **Good (Pending Live Test)** | CRIT-02 closed, CSRF enforced on cookie mutations, webhook replay/amount/binding fixed, Cashfree prod fail-closed, enum allowlists + error handler added. Open: `AK-MS-*` unpredictability, live webhook test once Cashfree keys set. |
| **Database Security** | **Poor (Critical Risk)** | **Hardened Locally (Unverified Live)** | `firestore.rules` (eslint 0 errors) & `storage.rules` fixed, Firestore deletions propagated, atomic OTP transactions. Open: Firebase Rules deploy + emulator verification + GCP billing verification deadline (March 8, 2027). |
| **Frontend Security** | **Fair** | **Good (CSP Inline Follow-Up)** | SVG uploads blocked, PDF iframe sandboxed, `authFetch` origin-scoped, `guestAccessToken` moved to header, `*.arthsankalp.com` wildcard removed, demo leftovers removed. Open: remove `'unsafe-inline'` in HTML CSP & `sessionStorage` token. |
| **Infrastructure / Headers** | **Poor–Fair** | **Good (Pending Vercel Deploy)** | HSTS + HTTPS redirect + CORS safe live; missing HTML/static headers & overly broad `/api/*` CSP fixed in `vercel.json` / `server.ts`. Open: live header re-check post-deploy + env secret setup. |
| **Dependency Security** | **Fair (7 CVEs, 0 Critical)** | **PASS (0 CVEs)** | Post-audit remediation upgraded `firebase` (`13.5.1`) + overrides (`@grpc/grpc-js@1.14.7`, `ws@8.23.4`, `minimatch@11.0.33`, `@isaacs/nonrecursive-glob-match@1.1.15`); `npm audit --json` reports 0 vulnerabilities. |
| **Overall Security Posture** | **Critical / Not Production-Ready** | **Conditionally Improved — Blocked on Deployment & Config** | Local code addresses all Critical & major High findings (38/38 tests + 13/13 route probes pass). **Cannot be rated production-ready until deployed to Vercel + Firebase, secrets are configured, and live authenticated E2E + emulator checks succeed.** |
