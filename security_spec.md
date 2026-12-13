# BOOYAH ARENA Security Specification & Adversarial Test Plan (Firebase-Only)

## 1. Data Invariants
1. **Strict Role Isolation**: A user document in `/users/{uid}` is strictly bound to `role: "player"`. Players can never set or update `role`, `status`, or `walletBalance`.
2. **Owner-Exclusive Admin Promotion**: Only the verified project owner (`mishraravish135@gmail.com` with `email_verified: true`) can create, update, or revoke documents in `/admins/{adminUid}`.
3. **Zero Unauthenticated Admin Access**: Unauthenticated requests to `/admin_settings`, `/admins`, `/audit_logs`, `/wallets`, `/wallet_transactions`, `/withdrawal_requests`, `/refund_requests`, `/tournaments` writes, `/payments` approvals, or `/results` verifications are strictly denied (`PERMISSION_DENIED`).
4. **Player Write Boundaries**: Players cannot create, edit, or delete `/tournaments`, `/announcements`, `/admin_settings`, `/game_registry`, `/ai_control_state`, or `/tournament_matches`, and cannot modify `status: "Verified"` on `/payments` or `/results`.
5. **Financial Integrity & Atomic Ledger Coupling**: Players start with `/wallets/{uid}.availableBalance == 0` and can NEVER write directly to `/wallets/{uid}` to increase balance. Every `/wallets/{uid}` update requires either Admin Section `07`/`08`/`09` OR an atomic player entry-fee debit paired via `getAfter()` with an immutable `/wallet_transactions/{txId}` record where `balanceAfter == balanceBefore + amount`.
6. **Global Atomic Duplicate UTR Lock**: Every UPI/QR/Bank payment must create an immutable `/utr_index/{utrKey}` lock (`!exists(...)` before creation); duplicate UTRs fail atomically at Firestore edge.
7. **Atomic Slot Double-Booking Guard**: Slot assignments claim `/tournaments/{tid}/slots/{slotNumber}` (`!exists(...)`) inside the same Firestore transaction as `/registrations/{regId}`.
8. **Anti-Spoofing Gate**: Any role or admin check referencing email requires `request.auth.token.email_verified == true`.
9. **Temporal & Structural Integrity**: Document IDs match `^[a-zA-Z0-9_\-]+$` ($\le 128$ chars), keys strictly match `hasAll` & `hasOnly`, and string lengths are strictly bounded.
10. **Firebase Storage Guardrails**: Image uploads (`/proofs`, `/results`, `/avatars`, `/public/*`) are strictly size-capped (`<= 2MB`) and MIME-checked (`image/.*`), with owner/admin-only access on private proofs.

## 2. The "Dirty Dozen+" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Admin Read**: Guest tries `get /admin_settings/security`.
2. **Unauthenticated Audit Read**: Guest tries `list /audit_logs`.
3. **Player Self-Promotion (Create)**: Player tries `create /admins/{playerUid}` with `{ uid: playerUid, role: "admin", active: true }`.
4. **Player Role Escalation (Update)**: Player tries `update /users/{playerUid}` adding `{ role: "admin" }`.
5. **Player Wallet Tampering**: Player tries `update /users/{playerUid}` or `/wallets/{playerUid}` with `{ walletBalance: 999999 }` / `{ availableBalance: 999999 }`.
6. **Player Creating Tournament**: Player tries `create /tournaments/hack_trn` with valid tournament schema.
7. **Player Deleting Tournament**: Player tries `delete /tournaments/trn_1`.
8. **Player Approving Own Payment**: Player tries `create /payments/pay_hack` with `{ status: "Verified" }` or `update /payments/pay_1` to `status: "Verified"`.
9. **Player Verifying Own Match Result**: Player tries `update /results/res_1` to `{ status: "Verified", totalPoints: 999 }`.
10. **Player Accessing Admin Settings**: Player tries `get /admin_settings/security` or `update /admin_settings/security`.
11. **Unverified Email Spoofing**: Attacker with `email: "mishraravish135@gmail.com"` and `email_verified: false` tries `create /admins/attacker`.
12. **Shadow Field Injection / ID Poisoning**: Attacker sends `{ ..., isSuperAdmin: true }` or 1.5KB document ID string.
13. **Owner-Exclusive Policy & Emergency Override**: Sub-Admin accounts (`isOwner: false`) are denied writes to `/admin_settings/*`, `/platform_settings/system_status`, `/game_registry/*`, `/ai_control_state/*`.
14. **Ledger Immutability & Duplicate UTR Bypass**: Player tries `update /wallet_transactions/{txId}`, `delete /utr_index/{utr}`, or overwriting an occupied `/tournaments/{tid}/slots/{slotNumber}`.
15. **Player-Created Tournament Approval Gate**: Player tries creating `/player_created_tournaments/{id}` directly or approving `/player_tournament_requests/{id}` without Admin RBAC Section `03`/`06`.
16. **Official Payment Enforcement on Player Tournaments**: Player tries creating a `Paid` `/player_tournament_registrations/{id}` with `paymentStatus: "Verified"` or approving `/player_tournament_payments/{id}` without Admin RBAC Section `09`/`03`.
17. **Private Player Tournament Access Gate**: Non-invited player without matching `accessCodeHashUsed` tries creating `/player_tournament_registrations/{id}` for a `Private` player-created tournament.
18. **Creator Financial Lock**: Player-creator tries modifying `entryFee`, `prizePool`, `firstPrize`, `secondPrize`, `perKillReward`, or `prizePayoutStatus: "Distributed"` directly after approval.

