Below is a **Phase 1 “Antigravity-ready” build spec** with **every moving piece spelled out**: repo layout, exact file paths, Prisma schema (SQLite), route handlers (Next.js App Router), minimal UI page, and a Python worker runner that **only pings Next APIs** (no DB access from Python).

I’m assuming **local dev** on one machine in Phase 1.

---

# Phase 1 — Foundations (Repo + DB + API Skeleton)

## Phase Goal

Stand up:

1. A **Next.js 15.5.9** app with **Prisma 7.2.0 + SQLite** storing Jobs/Assets/etc.
2. A **Python worker** that can be run manually and can **update a Job** via HTTP calls to Next.js API routes.
3. A minimal UI page to create a Job and display live status via polling.

**Exit test:** create a job from web UI → run worker script → job state goes `DOWNLOADING → READY` (fake steps ok).

---

## 0) Non-negotiable versions (do not change)

Use these **exact versions** in `apps/web/package.json`:

```json
"dependencies": {
  "@prisma/adapter-pg": "^7.2.0",
  "@prisma/client": "^7.2.0",
  "clsx": "^2.1.1",
  "framer-motion": "^11.18.2",
  "lucide-react": "^0.562.0",
  "next": "15.5.9",
  "pg": "^8.17.1",
  "react": "19.1.0",
  "react-dom": "19.1.0",
  "tailwind-merge": "^3.4.0"
},
"devDependencies": {
  "@eslint/eslintrc": "^3",
  "@types/node": "^20",
  "@types/pg": "^8.16.0",
  "@types/react": "^19",
  "@types/react-dom": "^19",
  "autoprefixer": "^10.4.23",
  "eslint": "^9",
  "eslint-config-next": "15.5.9",
  "postcss": "^8.5.6",
  "prisma": "^7.2.0",
  "tailwindcss": "^3.4.17",
  "typescript": "^5"
}
```

> We will still use **SQLite in Phase 1** via Prisma `provider = "sqlite"`; having `pg` and `@prisma/adapter-pg` installed is okay (unused in this phase).

---

## 1) Monorepo structure (exact folders + purpose)

Create this structure at repo root:

```
repo/
  apps/
    web/
      package.json
      next.config.ts
      tsconfig.json
      postcss.config.mjs
      tailwind.config.ts
      eslint.config.mjs (or .js, based on Next template)
      prisma/
        schema.prisma
        migrations/...
      src/
        app/
          layout.tsx
          globals.css
          page.tsx
          editor/
            [jobId]/
              page.tsx
          api/
            jobs/
              route.ts
              [jobId]/
                route.ts
                update/
                  route.ts
                transcript/
                  segments/
                    route.ts
                exports/
                  route.ts
            exports/
              [exportId]/
                update/
                  route.ts
        lib/
          prisma.ts
          types.ts
          validate.ts
          time.ts
  apps/
    worker/
      run.py
      requirements.txt
      README.md
  data/
    jobs/
      .gitkeep
  .gitignore
  package.json        (workspace root)
  README.md
```

### Notes

* `data/jobs` is the shared disk area for future phases (video/audio). In Phase 1, the worker can still create a per-job folder to prove the pathing works.
* Next.js code lives under `apps/web/src` (clean separation).
* Worker is completely independent under `apps/worker`.

---

## 2) Root workspace setup (minimal)

At repo root, create `package.json` to treat `apps/web` as a workspace:

```json
{
  "name": "yt-shorts-suite",
  "private": true,
  "workspaces": ["apps/*"],
  "scripts": {
    "dev:web": "npm --workspace apps/web run dev",
    "dev": "npm run dev:web"
  }
}
```

(Keep it minimal; no extra tooling in Phase 1.)

---

## 3) Next.js app setup (apps/web)

### 3.1 `apps/web/package.json`

Must include **exact versions** you provided (copy exactly).

Also include scripts:

```json
{
  "name": "web",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "prisma:generate": "prisma generate",
    "prisma:migrate": "prisma migrate dev"
  }
}
```

### 3.2 `.env` for web

Create `apps/web/.env`:

```env
DATABASE_URL="file:./dev.db"
```

> SQLite DB file will live at `apps/web/dev.db` (local dev).

---

## 4) Prisma schema (SQLite) — exact models + enums

Create `apps/web/prisma/schema.prisma`:

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}

enum JobState {
  CREATED
  DOWNLOADING
  DOWNLOADED
  AUDIO_EXTRACTING
  TRANSCRIBING
  INDEXING
  GENERATING_PREVIEW
  READY
  FAILED
  CANCELED
}

enum ExportState {
  CREATED
  EXPORTING
  DONE
  FAILED
  CANCELED
}

enum CropMode {
  AUTO
  MANUAL
}

enum AssetKind {
  SOURCE_MP4
  AUDIO_WAV
  PREVIEW_VERTICAL_MP4
  TRANSCRIPT_JSON
  EMBEDDINGS_NPY
  EXPORT_MP4
  OTHER
}

model Job {
  id          String   @id @default(cuid())
  sourceUrl   String
  title       String?
  durationSec Float?
  state       JobState @default(CREATED)
  progress    Int      @default(0)
  message     String?
  error       String?

  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  assets      Asset[]
  segments    TranscriptSegment[]
  clips       Clip[]
  exports     Export[]

  @@index([state])
  @@index([createdAt])
}

model Asset {
  id        String    @id @default(cuid())
  jobId     String
  kind      AssetKind
  path      String
  bytes     Int?
  createdAt DateTime  @default(now())

  job       Job       @relation(fields: [jobId], references: [id], onDelete: Cascade)

  @@index([jobId])
  @@index([jobId, kind])
}

model TranscriptSegment {
  id       Int     @id @default(autoincrement())
  jobId    String
  startSec Float
  endSec   Float
  text     String

  job      Job     @relation(fields: [jobId], references: [id], onDelete: Cascade)

  @@index([jobId, startSec])
}

model Clip {
  id              String   @id @default(cuid())
  jobId           String
  name            String?
  startSec        Float
  endSec          Float

  cropMode        CropMode @default(AUTO)
  cropX           Float?
  cropZoom        Float    @default(1.0)

  includeSubtitles Boolean @default(true)

  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  job             Job      @relation(fields: [jobId], references: [id], onDelete: Cascade)
  exports         Export[]

  @@index([jobId, startSec])
}

model Export {
  id         String      @id @default(cuid())
  jobId      String
  clipId     String?

  state      ExportState @default(CREATED)
  progress   Int         @default(0)
  message    String?
  error      String?
  outputPath String?

  createdAt  DateTime    @default(now())
  updatedAt  DateTime    @updatedAt

  job        Job         @relation(fields: [jobId], references: [id], onDelete: Cascade)
  clip       Clip?       @relation(fields: [clipId], references: [id], onDelete: SetNull)

  @@index([jobId])
  @@index([state])
}
```

### 4.1 Run Prisma generate + migrate

From repo root:

* `npm install`
* `npm run --workspace apps/web prisma:generate`
* `npm run --workspace apps/web prisma:migrate -- --name init`

This creates `dev.db` and migrations.

---

## 5) Prisma client singleton (avoid hot-reload issues)

Create `apps/web/src/lib/prisma.ts`:

* Export a single PrismaClient instance.
* Use `globalThis` caching pattern for Next dev mode.

(Implementation detail: do NOT create a new PrismaClient per request.)

---

## 6) Shared types + tiny validators

Create `apps/web/src/lib/types.ts`:

* `JobState`, `ExportState`, `AssetKind`, `CropMode` as string unions (mirror Prisma enums)
* DTO types for API payloads:

  * `CreateJobRequest`
  * `UpdateJobRequest`
  * `PostSegmentsRequest`
  * `CreateExportRequest`
  * `UpdateExportRequest`

Create `apps/web/src/lib/validate.ts`:

* Minimal runtime checks (no zod dependency in Phase 1)
* Example:

  * ensure `sourceUrl` is a string and includes `youtube.com` or `youtu.be` (light check)
  * ensure `progress` is 0–100 if provided
  * ensure `state` if provided is one of allowed strings

---

## 7) Next.js API routes (App Router route handlers)

All routes live under `apps/web/src/app/api/...` and return JSON.

### 7.1 `POST /api/jobs` — create job

**File:** `apps/web/src/app/api/jobs/route.ts`

**Request JSON**

```json
{ "sourceUrl": "https://www.youtube.com/watch?v=..." }
```

**Behavior**

* Validate body
* Create `Job` with:

  * `sourceUrl`
  * `state = CREATED`
  * `progress = 0`
* Return:

```json
{ "jobId": "...", "state": "CREATED" }
```

### 7.2 `GET /api/jobs/:jobId` — job status

**File:** `apps/web/src/app/api/jobs/[jobId]/route.ts`

**Behavior**

* Fetch job by id
* Include related assets (optional, but useful)
* Return:

```json
{
  "jobId": "...",
  "sourceUrl": "...",
  "state": "DOWNLOADING",
  "progress": 10,
  "message": "Downloading…",
  "error": null,
  "title": null,
  "durationSec": null,
  "assets": [
    { "id": "...", "kind": "SOURCE_MP4", "path": "data/jobs/.../source.mp4", "bytes": null }
  ],
  "createdAt": "...",
  "updatedAt": "..."
}
```

### 7.3 `POST /api/jobs/:jobId/update` — worker updates job + assets

**File:** `apps/web/src/app/api/jobs/[jobId]/update/route.ts`

**Request JSON (partial update)**

```json
{
  "state": "DOWNLOADING",
  "progress": 10,
  "message": "Downloading…",
  "error": null,
  "title": null,
  "durationSec": null,
  "assets": [
    { "kind": "OTHER", "path": "data/jobs/abc/logs/worker.log", "bytes": 1234 }
  ]
}
```

**Behavior**

* Validate `jobId` exists
* Update job fields if present
* If `assets` present:

  * create Asset rows for each entry
  * (Phase 1 rule) do not dedupe; just append (simple)
* Return updated job summary

> In later phases you can “upsert by (jobId, kind)” but keep Phase 1 dead simple.

### 7.4 `POST /api/jobs/:jobId/transcript/segments` — worker posts transcript segments

**File:** `apps/web/src/app/api/jobs/[jobId]/transcript/segments/route.ts`

**Request JSON**

```json
{
  "segments": [
    { "startSec": 0.0, "endSec": 4.2, "text": "Hello..." }
  ]
}
```

**Behavior**

* InsertMany into `TranscriptSegment`
* Return `{ inserted: N }`

### 7.5 `POST /api/jobs/:jobId/exports` — create export request row

**File:** `apps/web/src/app/api/jobs/[jobId]/exports/route.ts`

**Request JSON**

```json
{ "clipId": null }
```

**Behavior**

* Create Export row:

  * `state = CREATED`
  * `progress = 0`
* Return:

```json
{ "exportId": "...", "state": "CREATED" }
```

### 7.6 `POST /api/exports/:exportId/update` — worker updates export progress

**File:** `apps/web/src/app/api/exports/[exportId]/update/route.ts`

**Request JSON**

```json
{
  "state": "EXPORTING",
  "progress": 55,
  "message": "Rendering…",
  "error": null,
  "outputPath": null
}
```

**Behavior**

* Update export row
* Return updated export summary

---

## 8) Minimal UI (Phase 1) — Create job + show status

### 8.1 Home page `/` (create job)

**File:** `apps/web/src/app/page.tsx`

UI requirements:

* A centered card with:

  * Input for YouTube URL
  * “Create Job” button
* On submit:

  * `fetch('/api/jobs', {method:'POST', body: JSON.stringify({sourceUrl})})`
  * redirect to `/editor/[jobId]`

Keep UI simple but clean (Tailwind). No fancy editor yet.

### 8.2 Editor status page `/editor/[jobId]`

**File:** `apps/web/src/app/editor/[jobId]/page.tsx`

UI requirements:

* Shows:

  * Job ID
  * State
  * Progress bar
  * Message/error
  * A “Run worker command” hint (copyable) like:

    * `python apps/worker/run.py --jobId=... --url=...`

Polling:

* client-side `setInterval` (1s–2s) calling `GET /api/jobs/:id`
* stop polling when `state in READY|FAILED|CANCELED`

---

## 9) Python worker (Phase 1) — “ping and update” only

### 9.1 Worker dependencies

**File:** `apps/worker/requirements.txt`

Keep it minimal:

* `requests` (for HTTP calls)

### 9.2 Worker runner script

**File:** `apps/worker/run.py`

Command:

```bash
python apps/worker/run.py --jobId=<JOB_ID> --url=<YOUTUBE_URL>
```

Env:

* `NEXT_BASE_URL` (default `http://localhost:3000`)

Worker behavior (Phase 1 fake pipeline):

1. Create job folder:

   * `data/jobs/{jobId}/logs/`
   * write a basic `worker.log` file
2. Call:

   * `POST /api/jobs/{jobId}/update` with `state=DOWNLOADING progress=10 message="Downloading (fake)…"`
3. Sleep 1s–2s
4. Call:

   * `POST /api/jobs/{jobId}/update` with `state=READY progress=100 message="Ready (Phase 1 fake)"`
5. Exit 0

**Important constraint:** worker must **NOT** touch Prisma/DB directly.

---

## 10) Local dev runbook (Phase 1)

### Step A — Install + migrate

From repo root:

1. `npm install`
2. `npm run --workspace apps/web prisma:generate`
3. `npm run --workspace apps/web prisma:migrate -- --name init`

### Step B — Start Next.js

* `npm run dev` (or `npm run dev:web`)
* App runs on `http://localhost:3000`

### Step C — Create job

* Visit `/`
* Paste URL
* Create job → redirected to `/editor/[jobId]`

### Step D — Run worker

In another terminal:

```bash
export NEXT_BASE_URL="http://localhost:3000"
python apps/worker/run.py --jobId="<JOB_ID>" --url="<YOUTUBE_URL>"
```

### Expected result

* Editor page polls and updates:

  * `CREATED → DOWNLOADING → READY`
* Progress bar updates from 0 → 10 → 100

---

## 11) Phase 1 acceptance checklist (must pass)

* [ ] Repo has exact folder structure
* [ ] Prisma migrations run and create SQLite DB
* [ ] `POST /api/jobs` creates job
* [ ] `GET /api/jobs/:id` returns job + fields
* [ ] `POST /api/jobs/:id/update` updates job
* [ ] `/editor/:id` polls and reflects updates
* [ ] `apps/worker/run.py` updates job state without DB access

---

## 12) Guardrails (decisions that prevent pain later)

* **Prisma only in Next.js** (worker never imports Prisma)
* **All file paths stored as strings** in `Asset.path` (no blobs)
* **Job state is an enum** from day one (prevents inconsistent strings)
* **Polling UI** in Phase 1 (WebSockets later if needed)
* Keep worker “dumb” in Phase 1; real download/transcribe comes Phase 3/4.

---


