---
paths:
  - "src/shared/putFile.ts"
  - "src/shared/orLost*"
  - "src/shared/withRetry.ts"
  - "src/public/chunkedUpload.ts"
  - "src/public/components/SubmissionForm.tsx"
  - "src/public/PublicAbsence.tsx"
  - "src/public/PublicSignup.tsx"
  - "src/director/hooks/useLessons.ts"
  - "src/director/hooks/useMemberRequests.ts"
  - "src/director/teacher/LessonAttachmentsCell.tsx"
  - "src/director/components/FileUpload.tsx"
  - "src/director/member/audioStore.ts"
  - "src/director/member/libraryStore.ts"
  - "src/director/member/markImages.ts"
  - "src/director/personnel/ReplacePart.tsx"
---

# Uploads that lose their connection (Jan 2027, #stalled-uploads, both sites)

- **Every file goes up through `putFile`** (`src/shared/putFile.ts`), and a file sent straight to a function, or any
  step an upload waits on (`getDownloadURL`, compose, begin, commit), is wrapped in `orLost` (`src/shared/orLost.ts`).
  Nothing moved for 20 seconds, then no answer from the internet for 10 more: it ends with
  `storage/retry-limit-exceeded`. A gap of ten seconds carries on by itself.
- **Slow is not lost.** An upload is never ended by a clock. While bytes move, or the internet answers, it goes on.
- **Never set `maxUploadRetryTime`** to do this. It is counted for each request from its start, not for a stall, and a
  line that went silent is not ended by it at all.
- **`withRetry` does not try a lost connection again**: three waits would be a minute and a half. It reads `lost`, never the code:
  Storage's own error of that code is still tried three times. A student's video
  keeps its finished pieces, so pressing Submit again sends only the rest.
- **The screen keeps what was typed and the picked file**, and offers the same button or Try again. A retry must not
  make a second record: Firestore keeps a create it could not send and sends it later. An absence report or a direct video
  submission pressed again waits for that same create, and an unfinished report's fields are locked.

Pinned in `orLost.selfcheck.ts`, which also fails on an upload started anywhere but `putFile`.
