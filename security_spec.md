# Security Specification — EMAKTAB NEXUS AI

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`accounts`, `settings`, `executions`, `activities`) is strictly owned by `userId` (`request.auth.uid == userId`), and every write requires `request.auth.token.email_verified == true`.
2. `ownerId` and `createdAt` fields are immutable after document creation.
3. Server timestamps (`request.time`) are enforced on `createdAt` and `updatedAt`.
4. All document IDs (`userId`, `accountId`, `settingId`, `runId`, `activityId`) must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
5. Audit logs (`activities`) are append-only (`create` and owner `read` allowed; client `update` denied; `delete` allowed only for owner purge if explicitly requested or denied for audit integrity—here client update is blocked, delete restricted to owner).
6. Terminal `ExecutionRun` states (`completed`, `failed`, `stopped`) lock against further mutations.

## 2. Adversarial Payload Scenarios ("Dirty Dozen")
1. Unauthenticated read of `/users/user123/accounts/acc1` -> `PERMISSION_DENIED`.
2. Cross-user read of `/users/victimUid/accounts/acc1` by `attackerUid` -> `PERMISSION_DENIED`.
3. Unverified email user creating `/users/user123` -> `PERMISSION_DENIED`.
4. Shadow field injection (`isAdmin: true`) on `/users/user123` create -> `PERMISSION_DENIED`.
5. Spoofed `ownerId` (`ownerId: "victimUid"`) inside `/users/attackerUid/accounts/acc1` -> `PERMISSION_DENIED`.
6. Oversized `accountId` (> 128 chars or containing `/`) -> `PERMISSION_DENIED`.
7. Client-forged `createdAt` timestamp not equal to `request.time` -> `PERMISSION_DENIED`.
8. Oversized `encryptedPassword` (> 2048 chars) -> `PERMISSION_DENIED`.
9. Updating immutable `ownerId` or `createdAt` on an existing account -> `PERMISSION_DENIED`.
10. Invalid `preferredLanguage` enum (`"de"`) on user profile update -> `PERMISSION_DENIED`.
11. Modifying a `completed` `ExecutionRun` document -> `PERMISSION_DENIED`.
12. Unbounded `steps` array (> 50 items) on `ExecutionRun` -> `PERMISSION_DENIED`.
