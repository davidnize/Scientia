# Scientia

Past papers, tutorial sheets, notes and memos for Zambian university students (UNZA, CBU and LMMU to start).

Flow: university → programme → year of study → that programme's own courses → files.

Each programme has its own course list for each year of study, e.g. Engineering → First Year → Maths, Physics, Biology, Chemistry. If two programmes both have a course with the same code, they are two separate courses with their own files.

```
scientia/
  scientia-api/   Express server (plain .js) that talks to PostgreSQL on Neon
  scientia-app/   React app (.jsx). The SAME code is the website and the Android app (Capacitor wraps it)
```

## 1. Run the server (scientia-api)

```bash
cd scientia-api
npm install
cp .env.example .env     # then open .env and fill in your values
npm run dev              # or: npm start
```

Fill in `.env`:
- `DATABASE_URL`: your Neon connection string (Neon dashboard → Connect). It ends with `?sslmode=require`.
- `ADMIN_KEY`: a long secret only you know. You type it on the hidden approvals page.

`schema.sql` has all the tables, in case you ever need a fresh database.

Neon still has the old tables with groups. They are empty, so to move Neon to the new tables run `migrate-to-programme-courses.sql` once in the Neon SQL Editor. It stops with an error and changes nothing if the courses table already has rows.

The server runs on http://localhost:3000.

### ⚠️ Never commit .env
`.env` holds your database password and admin key. It is already in `.gitignore`. Only `.env.example` (with fake values) goes to GitHub.

### Routes
| Route | What it does |
|---|---|
| GET /universities, /universities/:id/programmes, /programmes/:id/courses?year=1 | Catalog |
| GET /courses/search?q=MAT1100 | Course-code search |
| GET /courses/:id/materials | Approved files for a course |
| GET /files/:id | Sends the PDF (approved only) |
| POST /reports | Report flag (wrong course, missing page, blurry scan) |
| GET /sync?since=<time> | Offline sync: catalog + materials changed since last time |
| POST /uploads | Student upload (PDF, max 20 MB) with university_id, programme_id, year_of_study, course_code, exam_year, type. Always starts as pending |
| GET /uploads/status?ids=1,2 | My uploads statuses |
| /admin/... | Pending list, approve, reject, open pending file, reports. Needs header `x-admin-key` |

## 2. Run the app (scientia-app)

```bash
cd scientia-app
npm install
cp .env.example .env     # VITE_API_URL=http://localhost:3000
npm run dev              # website at http://localhost:5173
npm run build            # production files in dist/
```

Your approvals page has no link anywhere. Open it yourself at `http://localhost:5173/#/admin-approvals` and type your ADMIN_KEY. The server checks the key on every admin request, so students can't use it even if they find the page.

### Android app
```bash
npx cap add android      # first time only
npm run android:sync     # builds and copies into the Android project
npm run android:open     # opens Android Studio, then Run
```
On the phone, `localhost` means the phone itself, so set `VITE_API_URL` to your Render server address before building.

## Offline-first
- The catalog (universities, programmes, courses, file details) is saved on the device. Search runs on that copy, so it's instant and works offline.
  - Android: saved in SQLite (@capacitor-community/sqlite).
  - Website: localStorage fallback in `src/db/localDb.js`.
- `src/db/sync.js` calls `GET /sync?since=` on start, every 5 minutes, and when the internet comes back.
- Saved PDFs: Android app's private storage (Capacitor Filesystem, not Downloads). Website: IndexedDB.

## Still to do later
- PDF storage: uploads are saved in `scientia-api/uploads/` for now. They move to a private Hugging Face bucket later.
- First-page previews: the app shows `preview_url` when it exists, otherwise a paper icon. A preview script comes later.
- Reports are saved in `scientia-api/reports.log` for now (a reports table can come later).
- Hosting: server on Render free web service, database on Neon free (already created).
- Programmes and each programme's courses for every year still need to be added to the database (e.g. from each university's yearbook).
