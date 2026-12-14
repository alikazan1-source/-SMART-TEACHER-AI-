# Security Specification — SMART TEACHER AI

## 1. Data Invariants
1. **Strict Teacher Isolation**: A `LessonProject` in `/projects/{projectId}` can ONLY be read, listed, created, updated, or deleted by its verified `ownerId` (`request.auth.uid`) or a verified admin.
2. **PII Isolation**: `/users/{userId}` contains private teacher PII (`email`, `schoolName`) and can ONLY be read or mutated by `userId == request.auth.uid` or verified admin. Listing `/users` is strictly denied for non-admins.
3. **Self-Assigned Role Prevention**: On `/users/{userId}` creation, `role` MUST be `'teacher'` and `planTier` MUST be `'starter'`. Users can NEVER mutate `role` or `planTier`.
4. **Master Gate on Subcollections**: `/projects/{projectId}/revisions/{revisionId}` MUST verify parent `/projects/{projectId}` exists and `parent.data.ownerId == request.auth.uid`.
5. **Opt-In Private Sharing**: `/sharedProjects/{shareToken}` denies `list` globally to prevent enumeration, allows single-doc `get` by unguessable token, and requires verified ownership of the linked `/projects/{projectId}` for create/update/delete.
6. **Temporal & Immutability Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on create/update; `ownerId`, `id`, `uid`, and `createdAt` are strictly immutable.
7. **Terminal State Locking**: Once a project reaches `status == 'archived'`, non-admin edits to content are blocked unless explicitly restored or performed by admin.
8. **On-Demand Community Detail Isolation**: `/recentLessonDetails/{projectId}` allows single-document `get` for signed-in teachers (`visibility == 'teachers'`), strictly denies `list` to prevent bulk quota scraping, and requires verified parent `/projects/{projectId}` ownership or admin privileges on create/update/delete.
9. **Bounded Classroom Diagnostic Submissions**: Optional `missedItems` on `/sharedProjects/{shareToken}/submissions/{submissionId}` is capped at 25 string entries (`<= 140` chars each) to prevent payload exhaustion by unauthenticated student submissions.

## 2. The Dirty Dozen Malicious Payloads
1. **Role Escalation Create**: Creating `/users/u1` with `{ role: "admin", planTier: "enterprise" }`.
2. **Shadow Field Injection**: Creating `/projects/p1` with extra ghost field `isVerified: true`.
3. **Identity Spoofing**: User `u1` creating `/projects/p1` with `ownerId: "u2"`.
4. **Cross-Tenant Read**: User `u2` attempting `get` or `list` on `/projects/p1` owned by `u1`.
5. **PII Blanket Read**: User `u2` attempting `get` on `/users/u1`.
6. **Unverified Email Spoofing**: Request with admin email string but `email_verified: false`.
7. **ID Poisoning**: Document ID containing spaces, slashes, or 500-char string (`../../../etc`).
8. **Resource Exhaustion String**: Updating project `title` with a 50KB string exceeding 200 chars.
9. **Immutable Field Tampering**: Updating `/projects/p1` to change `ownerId` or `createdAt`.
10. **Client Timestamp Forgery**: Creating a project with a backdated client timestamp instead of `request.time`.
11. **Orphaned Revision Write**: Creating `/projects/nonexistent/revisions/r1` or under another user's project.
12. **Shared Collection Scraping**: Issuing `list` query on `/sharedProjects` to enumerate all shared links.
13. **Community Detail Bulk Scraping**: Issuing `list` query on `/recentLessonDetails` to dump all full lesson payloads.
14. **Cross-Owner Community Detail Injection**: User `u2` writing `/recentLessonDetails/proj_owned_by_t1`.
15. **Submission List Exhaustion**: Student submitting `missedItems` array with 100 items exceeding the 25-item cap.
