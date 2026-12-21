# CommunityLink authentication API

## Endpoints

All routes use the `/api/auth` prefix and return `{ "data": ... }` on success or `{ "error": { "code", "message" } }` on failure.

| Method and route | Purpose |
| --- | --- |
| `POST /register` | Create a pending member account with a password credential and profile. Starts verification through the configured provider. |
| `POST /login` | Sign in with an email address or E.164 phone number and password. Sets access and refresh cookies. |
| `POST /refresh` | Rotate the refresh token and issue a new short-lived access token. |
| `POST /logout` | Revoke the current session and clear both cookies. |
| `POST /forgot-password` | Request a reset through the account's matching email or phone. Always returns the same generic response. |
| `POST /reset-password` | Consume a single-use reset token, update the Argon2id hash, and revoke existing sessions. |
| `POST /verify/email` | Consume a single-use email verification token. |
| `POST /verify/phone` | Consume a single-use phone verification token. |
| `POST /verification/email/request` | Authenticated request to send a new email verification token. |
| `POST /verification/phone/request` | Authenticated request to send a new phone verification token. |
| `GET /me` | Return the authenticated member's safe profile and contact verification states. |
| `POST /change-password` | Check the current password, replace its hash, revoke other sessions and reset tokens, then issue a fresh session. |

Registration accepts `displayName`, `password`, and at least one of `email` or `phone`. Phone numbers must use E.164 format (for example, `+256...`). Passwords are 12–128 characters. Login accepts `identifier` and `password`.

## Session and token handling

- Passwords use Argon2id with 64 MiB memory, three iterations, and one lane.
- Access tokens are signed with HS256, expire after 15 minutes, and are stored only in an HTTP-only cookie.
- Refresh tokens are random 256-bit opaque values, stored only as SHA-256 hashes, expire after 30 days, and rotate transactionally. Each used refresh session is revoked.
- Both cookies use `SameSite=Lax`; `Secure` is enabled in production. The access cookie is scoped to `/api`, and the refresh cookie to `/api/auth`.
- Authenticated requests validate the signed access token, live session row, account status, and expiry. `SUSPENDED` and `CLOSED` accounts cannot authenticate.
- Login failures use the same response for unknown accounts, bad passwords, and unavailable account states. Recovery responses do not disclose whether an account exists.
- Authentication and recovery routes have IP rate limits. Configure `TRUST_PROXY_HOPS` to the exact trusted reverse-proxy hop count when deployed behind a proxy; leave it at `0` for direct/local traffic.
- The current rate-limit store is in-memory and suitable for one API process. Configure a shared store before running multiple API instances so limits apply across the deployment.

## Email and SMS provider configuration

`AuthDeliveryProvider` is the integration boundary. The default `UnconfiguredAuthDeliveryProvider` returns `not_configured`; it does not deliver messages and no verification/reset token is returned in an API response or logged. Registration reports its delivery state. Recovery always gives the same generic message and explicitly says delivery depends on provider configuration.

Email verification and password-reset delivery use the SMTP provider when all of `EMAIL_SMTP_HOST`, `EMAIL_SMTP_USER`, `EMAIL_SMTP_PASSWORD`, and `EMAIL_FROM_ADDRESS` are configured. Phone delivery remains unavailable until an SMS provider is configured. SMTP credentials must be kept in environment-managed secret storage; do not commit them. Emails contain expiring, single-use links and the API never returns their tokens. The integration tests use an in-memory provider that captures synthetic tokens only inside the test process.

Set `EMAIL_SMTP_PORT=465` and `EMAIL_SMTP_SECURE=true` for implicit TLS, or `EMAIL_SMTP_PORT=587` and `EMAIL_SMTP_SECURE=false` for STARTTLS, according to the mailbox provider's instructions. Set `PUBLIC_APP_URL` to the frontend base URL used in verification and reset links. Restart the backend after changing environment values. A successful registration response with `delivery: "sent"` means the SMTP server accepted the message; inbox delivery still depends on the mailbox provider and recipient filtering.

After adding the real SMTP settings to the ignored local `backend/.env`, run `npm run email:check` from the `backend` directory. This verifies the SMTP connection and authentication without sending an email or printing credential values. Then sign in to the pending account and request a fresh email verification from Account Profile; registration will also send a verification message for new accounts.

## Environment setup

Copy `backend/.env.example` to an ignored local `backend/.env`, retain the database URL already configured locally, and set `AUTH_ACCESS_TOKEN_SECRET` to at least 32 random characters (prefer 32 random bytes encoded as base64url). Set `CORS_ORIGINS` to the exact frontend origin. Use HTTPS in production. No real credentials belong in `.env.example` or source control.

## Integration testing

`npm test` uses uniquely generated synthetic users and removes them in teardown. It refuses databases whose host is not local or whose name is not `communitylink_db`. It needs the local database and a valid local `DATABASE_URL`; it does not use real member data. Test tokens are held in memory by the test delivery provider and are never sent to a real email or SMS provider.
