# Release Notes — كُشُوف || Koshoof

**Current Version**: 1.0.0 (Full Release)
**Published**: 2026-05-20

---

## v1.0.0 — Full Release

### New Features

- QR-based classroom attendance tracking with dynamic token rotation (5-minute expiry)
- Rule-based Trust Engine: GPS validation, session timing, impossible-velocity detection
- Manual check-in support for teacher override
- Student appeals system with evidence submission
- Grade management (quizzes, exams) with Excel import/export
- Fee tracking with payment confirmation workflow
- Telegram bot integration for student/parent notifications
- Student groups for batch attendance and analytics
- Bilingual UI (Arabic primary, RTL-optimized) with 400+ i18n keys
- Desktop application via Electron (Windows NSIS installer)
- Licensing server for subscription/activation management
- Admin dashboard for tenant, device, and activation code management

### Security Fixes

**Critical (C1–C5)**:
- C1: Removed default admin credentials — now loaded from `ADMIN_ACTIVATION_CODE`
- C2: All admin endpoints now require JWT authentication via `get_current_admin`
- C3: Replaced hardcoded `JWT_SECRET_KEY` in source with environment variable
- C4: Removed hardcoded database credentials from docker-compose.yml
- C5: Replaced weak `jinja2` with proper `passlib` for password hashing

**High (H1–H9)**:
- H1: Upgraded password hashing from SHA-1 to bcrypt (primary) + PBKDF2 fallback
- H2: Added rate limiting on auth endpoints via `slowapi`
- H3: Implemented refresh token rotation — old token invalidated on each use
- H4: Added HMAC-SHA256 integrity check for feature flag files
- H5: Added `tenantSuspended` feature flag — blocks all licensed API when set
- H6: License JWT now signed with RS256 (asymmetric) instead of HS256
- H7: Short-lived access JWTs (48h) with `jti` and token version tracking
- H8: Device-level soft revocation with `refresh_token_hash` clearing
- H9: Comprehensive audit logging for all security events

**Medium (M1–M6)**:
- M1: Added `MINIMAL_FEATURES` fallback when feature file is missing/invalid
- M2: Input validation on `/auth/register` and student creation endpoints
- M3: Added server-side feature flag enforcement (not just client-side hiding)
- M4: Token versioning — revoked devices get stale tokens rejected server-side
- M5: Added high-water mark time tamper detection
- M6: OS-bound token encryption via `safeStorage` (DPAPI/Keychain)

**Low (L1–L2)**:
- L1: Tightened CORS from wildcard to configurable origins
- L2: Added `is_deleted` soft-delete to critical tables

### Breaking Changes

- `require_feature` dependency now checks file vs DB features (must sync licensing)
- Feature flag file format changed to HMAC-signed JSON (see `core/features.py`)
- Access token duration reduced from indefinite to 48 hours
- Refresh token format changed to rotated opaque tokens (not JWTs)
- `/auth/login` now returns `access_token`, `refresh_token`, and `user` object (not flat fields)
- `TOKEN_VERSION_STALE` error requires client to call `/refresh`

### Known Issues

- Idle session timeout not implemented — tokens remain valid until expiry
- Account lockout after N failed attempts not implemented (rate limiting only)
- HTTPS enforcement requires reverse proxy configuration

---

## v0.9.0 — Beta

- Initial prototype with QR check-in and basic trust engine
- Simple licensing without rotation or token versioning
- SHA-1 password hashing (replaced in v1.0.0)
- No audit logging
- No feature gating
- Hardcoded secrets
