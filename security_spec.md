# Trilok Heights Security Specification

## Data Invariants
1. Public visitors can submit booking requests ONLY with `status: "Pending"`, valid Indian mobile number (`^(\+91)?[6-9][0-9]{9}$`), `checkOut > checkIn`, `guests` within `[1, 200]`, and `createdAt == request.time`.
2. Public visitors can NEVER read, list, update, or delete any document in `/bookings/{bookingId}` (strict PII isolation).
3. Public availability calendar reads `/availability/{dateKey}` containing only `dateKey`, `type` (`confirmed` | `blocked`), optional `bookingRefId`, and `updatedAt` — zero customer PII.
4. Only verified administrators (`request.auth.token.email == 'trilok.heights1@gmail.com' && request.auth.token.email_verified == true`, or listed in `/admins/{uid}`) can manage bookings, gallery, availability, global OPEN/BOOKED switch, notifications, and FCM tokens.
5. Admin passcode authentication runs strictly on the server (`/api/admin/auth/*`) using `ADMIN_PASSCODE` from `process.env` (or one-time claimed `scrypt` hash), never hardcoded or exposed to frontend code.
6. Public booking creation cannot bypass the global `BOOKED` switch when `/adminSettings/publicConfig.isOpen == false`.

## Adversarial ("Dirty Dozen") Payloads Tested Against Rules
1. Public create booking with `status: "Confirmed"` -> DENIED (`incoming().status == 'Pending'`).
2. Public `get` or `list` on `/bookings` -> DENIED (`isAdmin()` required).
3. Unverified email spoofing `trilok.heights1@gmail.com` with `email_verified: false` -> DENIED.
4. Public create booking with ghost field `isVerified: true` -> DENIED (`hasOnly`).
5. Public create booking with forged `createdAt` in the past -> DENIED (`== request.time`).
6. Public create booking with `checkOut <= checkIn` -> DENIED.
7. Public create booking with invalid mobile `"12345"` -> DENIED (`matches`).
8. Public create booking while `publicConfig.isOpen == false` -> DENIED.
9. Public write/delete on `/gallery/{id}` -> DENIED (`isAdmin()` required).
10. Public write/delete on `/availability/{dateKey}` -> DENIED (`isAdmin()` required).
11. Public spoofed `notifications` record without matching booking created in same batch -> DENIED (`existsAfter`).
12. Non-admin update on booking attempting to modify `bookingCode` or `createdAt` -> DENIED (`immutable` + `affectedKeys().hasOnly`).
