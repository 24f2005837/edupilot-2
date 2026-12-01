# Edupilot – Academic & Career Mentor

A web app that helps college students plan their day around their class timetable and build skills for a chosen career goal.
Built from the Edupilot internship report (Codec Technologies, 2026).

**Stack:** React + Vite + Tailwind CSS (frontend) · Node.js + Express (backend) · SQLite via built-in `node:sqlite` (database) · optional Google Gemini API.

## Features

| Module | What it does |
|---|---|
| **Student Setup** | Profile, career goal, study target. **Timetable via PDF upload, image upload (OCR) or manual entry**, plus assignments, exams, projects and attendance. |
| **AI Dashboard** | Today's classes (mark Present/Absent), free time slots, assignments, exam countdown, attendance with 75% safe-limit advice, study-hour logging and **Generate My AI Plan**. |
| **Career Roadmap** | 4 tracks (Web Developer, Software Engineer/DSA, Data Analyst, ML Engineer) with milestones, hours, tags, a mastery slider and *Mark Complete*. |
| **Analytics** | Weekly study chart, consistency, readiness score, streak, tasks done and skill breakdown. |
| **AI Chat Mentor** | Answers questions about your schedule, attendance and roadmap, and explains DSA topics. Works offline; uses Gemini if a key is connected. |
| **Settings** | Profile, reminders, light/dark theme, Gemini key (stored on the server, never sent back to the browser). |

### Timetable import, step by step
1. **Upload** a PDF or an image (PNG/JPG/WEBP, up to 8 MB).
2. Edupilot reads it:
   - **PDF with text** (exported from Word, Excel or the college portal): the text layer is read with *pdf.js*.
   - **Image/photo/screenshot:** read on your machine with *Tesseract OCR*. No internet or API key needed.
   - **Scanned PDF or messy photo:** connect a Gemini key in Settings and Gemini reads it.
3. The detected classes are shown for **review**. Choose *replace* or *add to existing*, fix anything in the editable table, then **Save timetable**.
4. Or skip the upload and **type classes in** with *Add class*.

Layouts it understands: grids with days down the side, grids with days across the top, and lists such as `Monday 09:00-10:00 Data Structures (Room 201)`. Lunch and break cells are skipped, and back-to-back periods of the same subject (labs) are merged. Times without AM/PM between 1 and 7 are treated as afternoon.

## Run it

You need **Node.js 22.13 or newer** (Node 24 LTS recommended). The database is Node's built-in SQLite, so there is nothing native to compile. On Node 22 you may see a harmless "SQLite is an experimental feature" warning.

```bash
npm run setup     # installs root, server and client dependencies
npm run dev       # API on :4000, web app on http://localhost:5173
```

For a single-server production run:

```bash
npm run build     # builds the React app
npm start         # serves app + API on http://localhost:4000
```

Run the tests with `npm test`. They cover attendance and free-slot maths (checked against the report's numbers), time parsing, and importing the three sample timetables in `samples/`.

**Optional AI:** paste a Gemini API key in *Settings → Gemini AI Integration*, or copy `server/.env.example` to `server/.env` and set `GEMINI_API_KEY`. Without a key, everything still works using the built-in OCR and mentor logic.

## Project structure

```
edupilot/
├── client/                React app
│   └── src/
│       ├── pages/         Dashboard, Roadmap, Analytics, Mentor, Setup, Settings
│       ├── components/    ui.jsx (cards, chips, bars), TimetableTab.jsx (upload + review + manual editor)
│       └── api.js         fetch helper
├── server/                Express API
│   ├── src/
│   │   ├── db.js          SQLite schema (students, timetable, attendance, tasks, roadmap_progress, study_logs, settings)
│   │   ├── routes/        api.js, timetable.js, mentor.js
│   │   ├── services/
│   │   │   ├── calc.js              attendance %, free slots, streak, consistency
│   │   │   ├── extract.js           PDF text / OCR → positioned words
│   │   │   ├── timetableParser.js   positioned words → timetable rows
│   │   │   ├── mentor.js            daily plan + rule-based chat
│   │   │   └── gemini.js            optional Gemini calls
│   │   └── data/roadmaps.js         career tracks (add a track here)
│   └── test/
└── samples/               example timetables (grid PDF, list PDF, photo)
```

## How the numbers are calculated

- **Attendance %** = attended ÷ held, rounded (22/24 → 92%). "Can miss" and "must attend" keep you at 75% or above.
- **Free slots** are the gaps of 30 minutes or more between classes inside your day window (default 08:00–21:00).
- **Roadmap completion** is the average mastery across milestones.
- **Consistency** is the average of min(hours ÷ daily target, 1) over the last 7 days.
- **Readiness** = 40% roadmap + 30% consistency + 30% average attendance.
- **Streak** counts consecutive days with study hours logged.

Attendance and scores are planning aids, not official records.

## Limitations (beta)

- Single student per installation; there are no logins yet.
- OCR works best on clear, straight screenshots or photos. Always review imported rows before saving.
- Reminder preferences are saved, but notifications are not sent outside the app yet.
