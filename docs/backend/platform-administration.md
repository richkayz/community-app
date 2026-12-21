# Platform administration

Platform roles are stored in `PlatformRoleAssignment`, separately from community memberships and community roles. `SUPER_ADMIN` can manage global roles, platform categories/settings, community status, listing moderation, and the protected audit view. `PLATFORM_ADMIN` can review members, verification requests, reports, and platform activity.

## Bootstrap the first Super Admin

Apply the additive Prisma migration with `npm run migrate:deploy` from `backend`, then choose an existing active account and run:

```powershell
npm run admin:bootstrap -- --email=admin@example.com
```

The command displays the matched active account and requires the operator to type its exact email interactively. It refuses non-interactive execution, refuses to run once a Super Admin exists, and writes an audit entry. It accepts no password or other credential on the command line. Additional platform roles are assigned from the protected `/admin/members` interface.

## Access and audit

The API checks the authenticated active account's platform role on every `/api/platform-admin` request. Community permissions remain unchanged. Account suspension and closure revoke active sessions. Audit records use the existing append-only application model; Super Admins can read the platform audit view, while the API exposes no audit edit or delete operation.

SMTP configuration is represented in the integration view as a configured/not-configured status only. Secret values are never included in platform configuration responses.

## MFA integration point

The platform authorization middleware is the central place to require an administrator step-up/MFA check once the project has an MFA enrollment and session-verification flow. The current authentication module does not yet provide MFA, so platform access currently relies on the existing authenticated session and role check.
