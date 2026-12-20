# CommunityLink database design

## Scope and principles

The initial PostgreSQL schema establishes storage for member identity, community membership, opportunities, community support, skills and resource exchange, consent-based communication, fundraising records, and safety operations. It is a foundation for backend modules, not a claim that those workflows are already implemented. Frontend sample content remains illustrative and is not seeded as real platform activity.

All primary keys use UUIDs. Time values use timezone-aware PostgreSQL timestamps. Monetary amounts use fixed precision decimals and ISO-style three-character currency codes; UGX is the initial default, not a restriction on later currencies. User-facing records include lifecycle status and timestamps. Sensitive records generally use restricted deletes or soft deletion, while credentials and sessions cascade with account deletion.

## Identity, authentication, and verification

`User` stores account identifiers and lifecycle state. Email and phone are nullable unique identifiers. `PasswordCredential` stores only a password hash; `AuthenticationSession` and `PasswordResetToken` store token hashes, expiry, and revocation/consumption timestamps. `MemberProfile` contains public profile fields, and `MemberSkill` associates profiles with a controlled skill catalogue. `VerificationRecord` supports progressive verification states and references evidence by storage key rather than storing identity-document bytes.

The database does not define password hashing, token generation, rate limiting, email delivery, or verification policy. Those belong in backend services. Do not put plaintext passwords, session tokens, private object URLs, or raw identity evidence in these tables.

## Communities and membership

`CommunityCategory` classifies `Community`. Each community owns role definitions and permission mappings through `CommunityRole`, `CommunityPermission`, and their join table. `CommunityMembership` is the current membership state; `MembershipApplication` captures an application and review state; `CommunityInvitation` supports expiring, hashed invitation tokens. `MembershipHistory` records state changes for an append-oriented timeline.

The unique community/user membership pair prevents duplicate current membership rows. Application services must transact approval with membership creation/update and history insertion. Authorization must check that a role belongs to the same community as the membership; cross-row business rules are not expressible by the current foreign keys alone.

## Opportunities and support

`Opportunity` can be public or community-associated and is owned by a publisher. `OpportunityApplication` tracks an individual's application; `OpportunityReferral` records a referral and recipient identifier. Status and expiry indexes support public listing and review queues.

`SupportRequest` keeps a short summary separate from optional `privateDetailsCiphertext` and its key version. Visibility defaults to private. The application must encrypt/decrypt private details, authorize each read, and only expose the summary permitted by the selected visibility. `SupportOffer`, `SupportRequestReview`, and `SupportRequestHistory` represent responses, moderation/review, and lifecycle history. A review or published listing does not mean assistance is guaranteed.

## Skills, services, and resources

`Skill` and `MemberSkill` describe member capabilities. `ServiceListing` and `ResourceListing` are separate discoverable listings with categories, owners, optional community scope, and lifecycle states. `ResourceExchange` tracks a request to share a listed resource; it does not represent a payment or imply that an exchange completed.

## Consent-based communication

`IntroductionRequest` records the sender, recipient, purpose, and state. Every `ConsentDecision` is retained as a decision event. `Conversation` references a consent decision and is intended to be created only in the same transaction that confirms the decision is an acceptance made by the intended recipient. The schema cannot express that conditional rule by itself. Services must enforce it and create only the permitted participants. Messages reference a sender and conversation; service authorization must check participant membership for every read/write. `ConversationClosure` records the terminal reason. Closure should be treated as irreversible by service policy.

## Fundraising and reconciliation

`Campaign` represents a community or member campaign. `CampaignApproval` records review events. `Pledge` is an intention to contribute and is deliberately distinct from `Contribution`, which records funds reported as received. Contributions can be linked to pledges but may also exist independently. `FinancialReconciliation` and `ContributionReconciliation` capture reconciliation evidence and matched amounts; they are not payment processing or a wallet ledger. Financial changes should be auditable and append-oriented. Reconciliation services must use transactions and validate totals/currency before changing contribution status.

## Safety, audit, and notifications

`MemberReport`, `ModerationReview`, and `ModerationAction` provide report and review records. Target references in reports/actions, `AuditLog`, and `Notification` are typed identifiers rather than direct FKs because they can refer to multiple modules; services must validate targets. `AuditLog` should be append-only through database permissions and application code. Notifications are user-scoped and can be marked read.

## Security and operational boundaries

- Apply least-privilege database credentials and use migrations for schema changes.
- Enforce authorization, ownership, state transitions, and community scoping in backend services; foreign keys alone do not authorize access.
- Use transactions for membership approval, consent acceptance plus conversation creation, moderation state changes, and financial reconciliation.
- Keep secrets in environment configuration and never store plaintext credentials or access tokens.
- Encrypt sensitive support detail before storage and keep encryption keys outside PostgreSQL.
- Apply retention, export, and account closure policies before hard deletion of records used for safety or financial accountability.
- Do not treat member verification as proof that every member, listing, opportunity, or claim is independently verified.

## Prisma and module setup

The project uses Prisma ORM 7's `prisma-client` generator with ESM output and a custom ignored generated-client directory. Backend package type is ESM and TypeScript uses NodeNext. Prisma 7 reads the datasource URL from `backend/prisma.config.ts`; it is intentionally absent from `schema.prisma`. PostgreSQL driver-adapter requirements must be addressed when the application creates a runtime Prisma client; this milestone only defines and migrates the schema.
