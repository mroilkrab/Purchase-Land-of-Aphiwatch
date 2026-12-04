# Firestore Security Specification

## 1. Data Invariants
1. **Identity & Email Verification**: All Firestore operations require an authenticated Firebase user with `request.auth.token.email_verified == true`.
2. **Portfolio Ownership & Admin Gate**: Only the bootstrapped owner (`aspowernetwork@gmail.com`), the document owner (`portfolioId == request.auth.uid`), or an explicitly active member in `/portfolio_members/{memberId}` may access `/land_portfolios/{portfolioId}`.
3. **No Blanket Collection Reads**: `allow list` is explicitly denied (`false`) on `/land_portfolios`. All reads target explicit document paths with `isValidId(portfolioId)`.
4. **Strict Payload Schema & Temporal Integrity**: Every `create` and `update` must satisfy `isValidPortfolioSnapshot(incoming())`, enforcing required keys, allowlisted keys (`hasOnly`), bounded `plots` list (`<= 500`), server timestamp (`updatedAt == request.time`), and non-spoofable `updatedByEmail`.

## 2. Dirty Dozen Security Test Payloads
1. Unauthenticated read on `/land_portfolios/apiwat_portfolio_shared` -> `PERMISSION_DENIED`.
2. Verified stranger (`other@gmail.com`, not in `portfolio_members`) reading `/land_portfolios/apiwat_portfolio_shared` -> `PERMISSION_DENIED`.
3. Spoofed email (`aspowernetwork@gmail.com` with `email_verified: false`) reading/writing -> `PERMISSION_DENIED`.
4. Collection list query on `/land_portfolios` -> `PERMISSION_DENIED`.
5. Create/Update with ghost field `{ ..., isAdmin: true }` -> `PERMISSION_DENIED` (`hasOnly` rejection).
6. Update spoofing `updatedByEmail: "aspowernetwork@gmail.com"` from another account -> `PERMISSION_DENIED`.
7. Create/Update with client-forged `updatedAt` != `request.time` -> `PERMISSION_DENIED`.
8. Oversized document ID (`> 128` chars or special chars `../bad`) -> `PERMISSION_DENIED` (`isValidId`).
9. Invalid `senderSessionId` containing spaces/script chars -> `PERMISSION_DENIED` (regex guard).
10. Non-list `plots` (e.g. `plots: "corrupt"`) or `plots.size() > 500` -> `PERMISSION_DENIED`.
11. Viewer member attempting to write `/land_portfolios/apiwat_portfolio_shared` -> `PERMISSION_DENIED`.
12. Non-admin member attempting to write `/portfolio_members/{id}` to escalate privileges -> `PERMISSION_DENIED`.
