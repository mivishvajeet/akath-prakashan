# Akath Prakashan — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Default Deny**: Every unmatched path is denied read and write (`allow read, write: if false`).
2. **Verified Universal Identity**: Standard mutations require a verified Firebase identity (`email_verified == true` OR verified `phone_number != null`). Bootstrapped admin recognition (`vishudhawle11111@gmail.com`) strictly requires `email_verified == true`.
3. **Zero Privilege Escalation**: Users can never set `role: "author"` or `role: "admin"` on create or modify `role` / `accountStatus` on update.
4. **PII Isolation**: `users`, `addresses`, `orders`, `cart_sessions`, `manuscripts`, `author_applications`, `notifications`, `inquiries`, and `newsletter` forbid blanket reads; non-owners cannot `get` or `list` another user's private records.
5. **Terminal State Locking**: Once an order reaches `delivered` or `cancelled`, or a manuscript reaches `accepted` or `declined`, non-admin mutations are permanently blocked.
6. **Immutable Financial & Inventory Audits**: `orders/{orderId}/payments/{paymentId}` and `inventory_transactions/{transactionId}` are immutable once written; non-admins cannot tamper with payment amounts, currency, or inventory deltas.
7. **Strict Key & Size Bounds**: Every create/update validates exact allowed keys (`hasAll` + `hasOnly`), string `.size()` ceilings, numeric ranges, array bounds (`wishlistBookIds <= 50`, `cart items <= 30`), and ID regex (`^[a-zA-Z0-9_\-]+$`).

## 2. The "Dirty Dozen" Adversarial Attack Payloads (All Must Fail)
1. **Self-Admin Escalation on Create (`users/{uid}`)**: `{ role: "admin", ... }` by a non-admin email → DENIED.
2. **Shadow Field Injection on Update (`users/{uid}`)**: Updating `name` alongside ghost key `isSuperAdmin: true` → DENIED (`hasOnly` + `affectedKeys`).
3. **Spoofed Unverified Admin Email (`admins/{uid}`)**: `email: "vishudhawle11111@gmail.com"` with `email_verified: false` → DENIED.
4. **Cross-User PII Read (`addresses/{otherId}`)**: Authenticated Reader B reading Reader A's shipping address → DENIED.
5. **Client-Side Order Price Tampering (`orders/{orderId}`)**: Owner updating `grandTotal: 1` while cancelling an order → DENIED (`affectedKeys().hasOnly(['status', 'updatedAt'])`).
6. **Post-Delivery Order Reopen (`orders/{orderId}`)**: Owner changing `status: "confirmed"` when `existing().status == "delivered"` → DENIED (terminal state lock).
7. **Forged Payment Record (`orders/{orderId}/payments/{payId}`)**: Reader creating a fake `status: "success"` Cashfree payment doc → DENIED (admin-only write).
8. **Self-Approving Manuscript (`manuscripts/{msId}`)**: Author setting `status: "accepted"` on their own manuscript → DENIED.
9. **Self-Approving Author Application (`author_applications/{appId}`)**: Reader updating `status: "approved"` → DENIED.
10. **Unbounded Cart Array / Denial-of-Wallet (`cart_sessions/{uid}`)**: Submitting 100 items or 10KB junk document ID → DENIED (`isValidId` + `items.size() <= 30`).
11. **Public Scraping of Unpublished Drafts (`books/{draftId}` / `articles/{draftId}`)**: Guest querying `publicationStatus == "draft"` → DENIED (`resource.data.publicationStatus == 'published'`).
12. **Inventory Ledger Tampering (`inventory_transactions/{txId}`)**: Non-admin creating or deleting an inventory audit transaction → DENIED.
