# CommunityLink database relationships

```mermaid
erDiagram
  USER ||--o| PASSWORD_CREDENTIAL : has
  USER ||--o{ AUTHENTICATION_SESSION : opens
  USER ||--o{ VERIFICATION_RECORD : verifies
  USER ||--o| MEMBER_PROFILE : describes
  MEMBER_PROFILE }o--o{ SKILL : has
  COMMUNITY_CATEGORY ||--o{ COMMUNITY : classifies
  COMMUNITY ||--o{ COMMUNITY_MEMBERSHIP : includes
  USER ||--o{ COMMUNITY_MEMBERSHIP : joins
  COMMUNITY ||--o{ MEMBERSHIP_APPLICATION : receives
  COMMUNITY ||--o{ COMMUNITY_INVITATION : issues
  COMMUNITY ||--o{ COMMUNITY_ROLE : defines
  COMMUNITY_ROLE }o--o{ COMMUNITY_PERMISSION : grants
  COMMUNITY ||--o{ OPPORTUNITY : hosts
  OPPORTUNITY ||--o{ OPPORTUNITY_APPLICATION : receives
  USER ||--o{ OPPORTUNITY_APPLICATION : submits
  SUPPORT_CATEGORY ||--o{ SUPPORT_REQUEST : categorizes
  USER ||--o{ SUPPORT_REQUEST : requests
  SUPPORT_REQUEST ||--o{ SUPPORT_OFFER : receives
  USER ||--o{ SUPPORT_OFFER : offers
  USER ||--o{ SERVICE_LISTING : publishes
  USER ||--o{ RESOURCE_LISTING : publishes
  RESOURCE_LISTING ||--o{ RESOURCE_EXCHANGE : requested
  INTRODUCTION_REQUEST ||--o{ CONSENT_DECISION : records
  CONSENT_DECISION ||--o| CONVERSATION : authorizes
  CONVERSATION ||--o{ CONVERSATION_PARTICIPANT : includes
  CONVERSATION ||--o{ MESSAGE : contains
  CAMPAIGN ||--o{ PLEDGE : receives_intent
  CAMPAIGN ||--o{ CONTRIBUTION : records_received_funds
  PLEDGE o|--o{ CONTRIBUTION : may_fulfill
  CONTRIBUTION ||--o{ CONTRIBUTION_RECONCILIATION : reconciled_by
  FINANCIAL_RECONCILIATION ||--o{ CONTRIBUTION_RECONCILIATION : includes
  USER ||--o{ MEMBER_REPORT : reports
  MEMBER_REPORT ||--o{ MODERATION_REVIEW : reviewed
  MEMBER_REPORT ||--o{ MODERATION_ACTION : may_result_in
  USER ||--o{ NOTIFICATION : receives
```

## Cardinality notes

- A user can have one credential and one profile, with multiple sessions and verification records.
- Community membership is unique per community/member pair. Applications and invitations are separate lifecycle records.
- A community may host multiple opportunities, support requests, listings, and campaigns; these records can also be platform-wide when the community relation is nullable.
- A support request can receive multiple offers and review/history events.
- An introduction has a sequence of consent decisions. A conversation references one decision; application logic must ensure it is an accepted decision by the intended recipient.
- Conversations contain participants and messages. Participant authorization is enforced in services.
- Pledges represent intent; contributions represent received funds. One pledge can be associated with multiple contribution records where partial fulfillment is recorded.
- Polymorphic moderation targets, audit targets, and notification targets are UUID/type pairs and therefore require application-level target validation.

## Data integrity that belongs in services

Use transactions for related state changes. Validate that membership roles belong to the matching community, consent belongs to the intended recipient, conversation participants match the consented parties, contribution and reconciliation currencies match, and recorded matched amounts do not exceed the relevant contribution. The schema supplies references and indexes but does not claim to enforce these cross-row policies.
