# NWSA Music Hub v2 — Comprehensive Build Specification & Prompt for Fable 5.1

## SYSTEM DIRECTIVE FOR FABLE 5.1
You are building a complete, production-ready v2 rebuild of the NWSA Music Hub web/mobile app.
- Execute all decisions explicitly stated in this prompt.
- **Mandatory Focus:** Build every legal compliance gate, privacy framework, and technical OS permission flow explicitly into the codebase from day one—no placeholders or deferred implementations.
- **Feasibility & Architecture Directive:** Structure the app using Expo (React Native) with custom Config Plugins for APNs, native PDF viewing, and local SQLite caching to guarantee immediate cross-platform/iOS deployability.
- Do NOT stall or stop to ask clarifying questions. Complete the build end-to-end based on these instructions.

## 0. SYSTEM OVERVIEW & ARCHITECTURE
### Target App & Organization
- App Name: NWSA Music Hub v2
- Organization: Music Division of New World School of the Arts (NWSA) — Miami Dade College (MDC) & Miami-Dade County Public Schools (MDCPS).
- Director: Dr. Grant Gilman
- Ensembles (5 Total): Symphony Orchestra, Philharmonic, Camerata String Orchestra, Opera Orchestra, College Chamber Orchestra.
- User Roles: Director, Teacher/Staff, Student (High School & College, including minors under 13/18), Parent/Guardian.
### Existing Tech Stack & Backend Migration
- Repository: d5nf9kcskk-byte/nwsa-music-hub
- Backend: Firebase (Firestore, Firebase Auth, Cloud Messaging, Cloud Storage, Cloud Functions / Webhooks).
- Firestore Schema Migration: Preserve and migrate 1:1 existing v1 collections (ensembles, students, events, announcements, repertoire, rosterOverrides, lessons). Extend schema for v2 (accounts, roles, parentLinks, lessonAttachments, auditLog, userConsents, inviteCodes). Output a complete JSON Schema migration map.

## 1. DESIGN & UX PRINCIPLES
1. 3-Second Rule & Minimal Navigation: Max 5 primary tab destinations. Exactly one primary path per feature.
2. Chat-First Paradigm: Persistent conversational assistant available on every view via floating quick-action bubble and full-screen Chat tab. Chat history persists per user account in Firestore.
3. Token-Light Hybrid AI Architecture: Local full-text indexing handles data retrieval; LLM tokens are reserved strictly for query intent parsing, response synthesis, and structured drafting.
4. Role-Tailored Dashboards: Dynamic home screen rendering based on authenticated user role.

## 2. CONVERSATIONAL SEARCH & NATURAL LANGUAGE ENGINE
- Persistent single thread per user with deep linking into bottom-sheet overlays.
- Scoped index searches across schedules, rosters, repertoire, announcements, and lesson notes according to role permissions.
- Ambiguous queries trigger clarifying questions rather than hallucinations.

## 3. PLATFORM & AUTHENTICATION SPECIFICATIONS
- Client Target: Native iOS/Android app built with Expo (React Native) utilizing Native Modules for embedded PDF viewing (react-native-pdf) and audio/video playback (expo-av).
- Authentication Matrix: Sign in with Apple (Mandatory per Apple App Store Guideline 4.8), Google OAuth, Yahoo OAuth, and Email + Password. No .edu or institutional email domain restriction required.
- First-Login Auto-Binding: Automatically matches authenticated email against student/teacher/parent records to populate personal schedules immediately upon entry.

## 4. LEGAL COMPLIANCE, PRIVACY FRAMEWORKS & PERMISSIONS ARCHITECTURE
### A. Legal & Regulatory Compliance Framework
1. FERPA Compliance ("School Official" Model): All student music education records are handled strictly under the FERPA "school official" educational exemption. Data is never sold, never shared with third-party ad networks, and never used to train external public LLMs or AI models.
2. COPPA Compliance (Under-13 Protections): For student accounts where age is under 13, independent registration is disabled. A Parent/Guardian account must be created and verified first. The parent account then initiates and approves the creation of the minor child's linked account.
3. First-Run Legal Consent Gate: On first app launch, unauthenticated users are met with a mandatory blocking consent screen. Users must explicitly check boxes agreeing to the Terms of Service and Privacy Policy before the account creation button becomes active. Audit Trail: write a record to userConsents containing userId, timestamp, ipAddress, deviceInfo, policyVersion. If terms are updated later, force re-acceptance on next login.
4. Data Deletion / Right to Be Forgotten: Self-service "Delete Account & Personal Data" button in Settings. Securely purges personal auth credentials, unlinks parent records, and anonymizes historical student roster data while preserving institutional aggregate lesson records required by school policy.
### B. Technical & Device Runtime Permissions Management
1. Push Notifications: prompted contextually after onboarding with an educational explanation.
2. Microphone & Audio Recording: requested lazily when tapping "Record Audio" in Lessons.
3. Photo Library & File Storage: requested on-demand when uploading PDFs or media.
4. Biometric Authentication (Face ID / Touch ID): optional fast-login toggle in Settings.

## 5. NAVIGATION STRUCTURE (OPTION A)
5 primary dynamic bottom tabs + omnipresent Chat entry point:
- Student: Home, Schedule, Music, Lessons, Chat
- Parent: Home (with Child Selector), Schedule, Music, Lessons, Chat
- Teacher: Home, Schedule, Lessons, Students, Chat
- Director: Home, Schedule, Music, Manage, Chat

## 6. DIRECTOR CONVERSATIONAL SCHEDULE EDITING ENGINE
- Natural language parsing for schedule adjustments (e.g., "Move Thursday's Symphony block").
- Deterministic conflict detection (room availability, student double-booking).
- Interactive Diff Preview Card requiring 1-tap confirmation before executing atomic writes.
- 24-hour Undo Schedule Change feature backed by a comprehensive auditLog collection.

## 7. LESSONS MODULE WORKFLOW
- Two-pane flow: "Last Time" (auto-loaded previous notes) and "This Lesson" (current notes, statuses: Scheduled, Completed, Cancelled, Rescheduled, attachments, practice goals).
- One-tap "Copy Forward" for recurring goals.
- Instant push alerts and embedded media streaming for scores and audio files.

## 8. PARENT-STUDENT LINKING
- Method 1 (Primary): Unique 6-character Invite Code generated by teacher/director.
- Method 2 (Director Bulk Tool): CSV roster import matching parent email addresses upon registration.
- Method 3 (Fallback): Claim & Approve request workflow verified by teacher/director.

## 9. ACCEPTANCE CRITERIA
1. Legal Consent Gate Test: fresh install blocks access until ToS and Privacy Policy accepted, writing audit metadata to userConsents.
2. Runtime Permission Flow Test: push requests trigger contextually after onboarding.
3. Student Onboarding Test: newly invited student completes Sign in with Apple, auto-links profile, views personal rehearsals.
4. Parent Access Boundaries Test: parent logs in via Invite Code, switches between linked children, sees strictly that child's data; rules block cross-student queries.
5. Director Natural Language Edit Test: director submits a schedule change, reviews conflict preview, confirms, verifies 24-hour undo restores previous state.
6. Data Deletion Test: account deletion purges credentials and anonymizes historical records.
