# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**YES English Center** — an IELTS exam preparation platform. Three distinct apps coexist in the same repo:
1. **Landing page + Mock tests** — vanilla JS, no build step, served from root
2. **Admin panel** — vanilla JS at `settings/admin/`, served as-is
3. **React Dashboard** — React 19 + Vite at `pages/dashboard/`, requires a separate build

All three share Firebase Auth, Firestore, and Storage via `config.js` (gitignored).

Deployment: cPanel copies the git checkout into `public_html` (see `.cpanel.yml`), so
the dashboard's **built output is committed** (`pages/dashboard/index.html` + `assets/`).
Cloud Functions and Firestore rules deploy separately via the Firebase CLI.

## Commands

### Root (main site / landing page)
```bash
npm run dev      # Vite dev server for main site
npm run build    # Vite build (dev convenience only — production serves source files)
npm run lint     # ESLint
```

### React Dashboard
```bash
cd pages/dashboard
npm install
npm run dev      # Vite dev server (base path: /pages/dashboard/)
npm run build    # Cleans assets/, restores index.dev.html entry, builds IN PLACE
                 # (outputs committed index.html + assets/ — commit them)
```

### Cloud Functions & Firestore rules
```bash
cd functions
npm install
npm run sync     # copies the test engine from pages/mock into functions/mock (gitignored; runs before every deploy)
npm run serve    # Firebase local emulator
npm run lint

# From repo root:
firebase deploy --only functions --project yes-english-center
firebase deploy --only firestore --project yes-english-center   # rules + indexes
```

## Architecture

### Vanilla JS Modules (`src/modules/`)
The landing starts in two steps. `src/first-screen.js` opens the page: the language, smooth scrolling and the glass stage (`ui/motion.js` → `stage/`). The loader goes when the glass word is ready, or after 2.6 s without it (`is-open` on `<html>`): the words and the student are there, the word stands as an outline and the glass flies in later. Then it brings Swiper and `src/main.js`, the orchestrator of everything else (Firebase, sign-in, data, sliders, forms, level test). A click on Login / Dashboard / Start the test that comes before that code is kept and made again. Keep this order: importing Firebase or the sliders into the first screen's files makes a slow phone wait 6 s instead of 3. Modules are exposed on `window.App.*` (the stage as `App.show`).

| Module | Responsibility |
|--------|---------------|
| `auth/` | Firebase Auth — email/password login, username lookup, role resolution; `auth-ui.js` owns the sign-in dialog. Any page that needs a signed-in user sends them to `/?login=1&next=<its own path>`: the landing opens the dialog and returns there after sign-in (there is no login.html) |
| `data/` | The landing's three public lists with multi-level caching (memory → IndexedDB → network). `public-lists.js` asks for them with plain Firestore REST requests, sent by a line in the head of `index.html`; the SDK, whose first answer takes 6 s from Uzbekistan, is only the fallback |
| `cache/` | IndexedDB wrapper with 30-minute TTL |
| `ui/` | Skeleton loaders, DOM rendering; `motion.js` = how the page itself moves (GSAP + ScrollTrigger + SplitText; `initMotion()` runs once and returns `{ words, glass }`). Whatever comes in goes through `come()`: it follows the element's live place on the screen **or** a clock, whichever is quicker, so nothing arrives late at any scroll speed; do not use one-shot ScrollTriggers for that, `marquee.js` = the curved wall of certificates (lens, drag, lightbox), `smooth-scroll.js` = Lenis, `scrollToTarget(target, { immediate })` |
| `stage/` | The living picture behind the whole landing, see "The landing's glass stage" |
| `language/` | i18n for English / Russian / Uzbek |
| `swiper/` | Swiper carousel configuration (groups, feedback) |
| `callback/` | Contact form → `submitContactForm` Cloud Function |
| `level-test/` | The landing's free 20-question CEFR test (`#level-test`, after `#results`): questions in `questions.js`, en/ru/uz words and per-level copy in `i18n.js`, the sitting in localStorage; the result page is the static `<dialog id="levelResult">`, whose form sends a consultation request to `submitLevelTest`. Answers are re-scored on the server (`functions/levelTest.js` holds a key per version of the questions: after changing them raise `TEST_VERSION` in `questions.js`, add the new key there under that number, and deploy the functions before the site) |
| `utils/` | Shared helpers, performance tracking |

### The landing's glass stage (`src/modules/stage/`, `landing.css`)
One fixed `<canvas id="stage">` behind the page, own raw WebGL2, no 3D library. The YES mark is a glass word; on scroll it breaks into 59 pieces, and the same pieces gather into each section's object, build the word again in the level test (3 per answer) and stand whole above the footer.
- **From pieces to the whole word there is never a cut**: `weld.js` lays the whole word over its pieces behind a seam of light that runs from Y to S, and keeps holes open where a piece is not home yet.
- **Places come from the HTML**: `data-glass="name"` is where an object stands, `data-picture` a photo that glass passes in front of, `.hero-word` / `.finale-word` the word, `.hero-image` the student. To move or resize an object, move its element. With `data-glass-inside` an object keeps inside that element whichever way it turns (the figures in the "About" cards).
- **Two ways to stand behind the page.** With a mouse the canvas is `position: fixed`: Lenis moves the page in the same frame the picture is drawn in. On a touch screen (and with "reduce motion") the browser moves the page by itself, a frame or two ahead of any script, and whatever is fixed trembles against the words. So there the canvas lies *in* the page (`ride` in `index.js`, `.stage-rail` in `landing.css`): pinned with the first screen, then carried along by the browser; the script only moves it on and draws what belongs there (`stage.shift`, `stage.pad`). Do not add effects that follow the scroll by script on touch screens. `<body>` must never become a scroller of its own (`overflow: clip`, not `hidden`), or everything pinned in it comes loose when a menu or a dialog opens.
- `index.js` reads places and scroll on every frame, `swarm.js` the pieces and their springs, `acts.js` what objects do (`ENTER` per section, `ANSWER` = twenty reactions **in the order of the test's questions**), `moods.js` the light of each section, `stage.js`/`shaders.js` the drawing, `kit.js` the `.glass` files. The reactions never tell right from wrong.
- The level test speaks to it with `yes:lt-question|answer|finish|leave`, the contact form with `yes:request-sent`.
- **Frosted panes**: about 40 CSS `backdrop-filter`s cost 37 fps, so the stage blurs behind them itself. A new pane gets no `backdrop-filter`; add it to `PANES` in `index.js` and to the `--frost: 1` list in `landing.css`.
- Classes on `<html>`: `stage-on`, `stage-frost` (the stage blurs the panes; a weak machine loses this first), `stage-off` (no WebGL2 or too slow: flat drawings and an ordinary first screen), `past-hero`, `over-footer`. With "reduce motion" everything stands still. Check all three after a change.
- **Low, wide screens** (`(min-width: 600px) and (max-height: 560px)`: a phone held sideways, a small window) keep the layout of a computer, made small; the stacked phone layout is `(max-width: 599.98px), (max-width: 900px) and (min-height: 560.02px)`, the same question in `landing.css` and `ui/motion.js`.
- **Models** are written by scripts in `docs/blender/` (never deployed): `Blender -b --factory-startup --python docs/blender/logo.py -- assets/glass/logo.glass`, `… objects.py -- assets/glass [name …]` (`quiz.glass`: one object per question; `page.glass`: the sections), `python3 docs/blender/studio.py assets/glass/studio.webp` (reflections), `python3 docs/blender/student_depth.py` (depth of the hero photo). A new question in the level test needs a new object and a new `ANSWER`; a new hero photo needs its phone copy (`image/header_img-m.webp`, 640×960) and its depth picture.
- `vendor/` holds GSAP 3.15.1, Swiper 12.1.2 and Lenis 1.3.19 on our own server: jsDelivr answered 403 on the owner's own network, and then sliders and scrolling died. `lenis.min.js` is wrapped in a function, because its build leaves one-letter globals that SplitText overwrites.
- English words in `index.html` must equal `en` in `lang.js`, or the page jumps when the language is applied.

### Cloud Functions (`functions/index.js`)
Firebase itself is set up in `functions/firebase.js` (`db`, `auth`, `counter`); every other file imports from there.

HTTP functions; all except the two public lead endpoints and the Telegram webhook require a Firebase ID token **and** a `users` profile (`memberFrom` in `functions/access.js`, which also holds the CORS origin list, the own-bucket image check and the bot's one-time codes):
- `createUser` / `deleteUser` — admin-only user management
- `generateAIFeedback` — Claude API grading of IELTS writing; 5 requests/week per user (RTDB counter, `WRITING_WEEKLY_LIMIT`), results cached in `aiWritingFeedback`. `WRITING_MODEL` (Opus 5.5, effort `high`) judges only the four criteria; task and overall bands are counted in `functions/writingBands.js` (task average rounded down to a half band), and the feedback page and dashboard re-count them the same way for older records
- `analyzeReadingAnalysis` — Claude API check of reading-analysis worksheets; 5/week per user
- `mockTest` (region `asia-south1`, next to the database; logic in `functions/mockTests.js`) — the only way a student gets a test or a Reading, Listening or full mock result. Actions: `list` (names), `open` (the test without answers; checks the PIN and notes it in `testAccess`; 10 wrong PINs in 10 minutes close it), `submit` (marks with the test pages' own engine and creates the result under the attempt id, so sending twice is harmless), `review` (the test with answers, for the owner of a result or staff), `types` (question types for the statistics, `questionTypes.js`). The browser side is `pages/mock/engine/api.js` (`callTests`)
- `sendTestNotification` — Telegram notifications for test/feedback submissions (types: `writing`, `fullmock`, `feedback`); full mock scores are read from the saved result, not from the request
- `submitContactForm` — public endpoint for the landing-page contact form
- `submitLevelTest` — public endpoint for the level test: `action:"start"` issues a signed token, `action:"submit"` checks it (≥45 s old, single use), re-scores the answers and sends the lead to Telegram. Both public endpoints share `functions/leadGuard.js`: origin allow-list, honeypot field `website`, name/phone validation, and sliding-window limits per IP (HMAC, never stored raw), per phone and site-wide, kept in the server-only `leadGuard` collection (`expireAt` is meant for a Firestore TTL policy). A limit is only recorded after Telegram accepted the message
- `generateStudyPlan` — builds the student's daily study plan (`studyPlans/{uid}`); Claude (Haiku) supplies only skill weights/weekly focuses/advice, all scheduling is deterministic in `functions/planner.js`; the level per skill comes from `functions/studentStats.js`, which runs the dashboard's own `progress.js`, so analyse mode and unfinished tests do not count; 3 generations/week per user, full non-AI fallback
- `createTelegramLink` — a one-time link (30 min, `telegramCodes`) that the Daily Plan page shows as "Connect Telegram"
- `dailyPlanBotWebhook` — Telegram webhook for @dailyplan_yes_bot: `/start <code>` from that link ties the chat to the account (an email alone no longer does); mapping stored in `telegramLinks/{chatId}` (server-only collection)
- `sendDailyPlanReminders` / `sendEveningNudges` — scheduled 07:00 / 20:00 Asia/Tashkent; morning task list and evening unfinished-tasks nudge; both auto-mark completed site tests server-side before checking

Secrets (`CLAUDE_API_KEY`, `TELEGRAM_*`, optional `LEAD_TOKEN_SECRET`) live in `functions/.env` (gitignored; see `functions/.env.example`).

### Firestore
Collections: `users`, `groups`, `results`, `feedbacks`, `readingTests`, `listeningTests`, `writingTests`, `fullmockTests`, `resultsReading`, `resultsListening`, `resultsWriting`, `resultFullmock`, `aiWritingFeedback`, `aiReadingAnalysis`, `userTargets`, `studyPlans`, `telegramLinks`, `telegramCodes`, `presence` (who is online), `leadGuard` and `testAccess` (server-only).

Security rules are versioned in `firestore.rules` and `storage.rules` (deployed via `firebase deploy --only firestore,storage`). Storage is admin-only except a student's own `profilePictures`; pages show files through tokenised download links, which do not pass the rules. Key invariants: only staff read the test documents (they hold the answers and the PIN); Reading, Listening and full mock results are written by `mockTest` only, a student creates only their own essays (`resultsWriting`, under their own sign-in email) and can never change their own `role` or `email`; only staff may list `users` (a student query needs `limit(1)`); public sign-up is switched off in Firebase Auth, accounts are made by `createUser`; landing-page collections (`groups`, `results`, `feedbacks`) are public-read/admin-write. See `docs/SECURITY.md` for the threat model and remaining known gaps.

### Role-Based Access
Three roles stored in Firestore `users` collection: `admin`, `teacher`, `student`. Cloud Functions verify admin role via Firestore before privileged operations. Frontend routes check role after auth; Firestore rules enforce it server-side.

### Mock Tests (`pages/mock/`)
Four test types: `reading/`, `listening/`, `writing/`, `full/`. Each is a self-contained HTML/JS/CSS bundle — no build step. A test comes from the `mockTest` function without its answers and its PIN, and the finished answers go back to it to be marked and saved; only essays are written from the page. `engine/openTest.js` opens a test (server, or the emptied copy in localStorage `ielts-tests:v1:<type>:<id>`), `engine/pin.js` is the PIN window, `engine/keys.js` (`withoutKeys`) takes the answers out: a new question type that keeps its answer under a new field name must be added there. Reading, listening and full mock marking runs on the server, so **a change to `grade.js`, `normalize.js` or a page's `questions.js` needs a functions deploy as well as the site**.

Reading, listening and writing are laid out like computer-delivered IELTS and keep the whole sitting in localStorage per uid+test (`session.js`), so refreshes and offline work lose nothing; results go out under a fixed attempt id and wait on the computer while offline (`submit.js`). Writing (mock only) uses the reading test's stylesheet plus `writing/writing.css`: instructions screen, one hour for both parts, task left / answer box with word count right, same `resultsWriting` shape and Telegram notification as before. The full mock (`full/`) runs those same three pages in turn with `?fullmock=<id>` (mock only, no staff pause/clear): `full/fullMock.html` is the entry and PIN gate, `full/flow.js` holds the sitting's progress (`ielts-fullmock:v1:<uid>:<id>`), and what is sent at the end (`full/shape.js` has the data adapters, shared with the server); each part hands its result on and opens the next, a finished part cannot be reopened, and the writing page sends the whole result. Reading and listening open in two modes chosen in the dashboard (`TestModeDialog.jsx`): the mock, and `?mode=analyse` (practice: no time limit, a stopwatch, "Clear all" for everyone; a separate sitting key with an `:analyse` suffix; results carry `mode: "analyse"`). Listening (`listening/components/audio.js`): in the mock the recording plays once across the part files and nobody can pause or seek; its position is `now - session.anchor`, re-derived from the audio while the page is open (stalls never skip audio) and running on while it is closed; test length = recording + 2 min checking time. In analyse mode everyone can pause (no panel, the stopwatch just stops) and seek ±10 s or via the bar; the position (`session.pos`) waits while the page is closed. Recordings are stored in Cache Storage for offline play only if the Storage bucket allows CORS — apply `storage.cors.json` once: `gcloud storage buckets update gs://yes-english-center.firebasestorage.app --cors-file=storage.cors.json`; without it they stream.

**Question engine (`pages/mock/engine/`)** — one system for every question type, shared by listening, reading and the full mock. `normalize.js` converts every legacy Firestore shape into canonical kinds (gap, gap-group, choice, multi-select, match, match-group, table, drag-slots, drag-inline, map-labelling); `render.js`/`dnd.js` hold the single renderer per kind; `grade.js` is the one grading path (comma/slash answer variants included). Pages keep only their flow (sections, passages, instruction bands, nav) and pass a small ctx (`engineCtx.js` in each page) for answer storage. To add a question type: add a normalize case, a renderer and a grade case in the engine — all three pages pick it up. The AUTHOR side (`author.js`/`author.css`) provides one prefillable editor form + collector per kind, used by every admin add/edit tool (`settings/admin/tests/add|edit/...`); new types also need an editor form + collector there. `leave.js` is the header's "Dashboard" link on every test page: mid-sitting in a timed test it asks first, because the clock (and the listening recording) keeps running while the student is away. Highlights and notes (`marks.js`) are character offsets painted onto rendered text, never stored HTML; a drag-and-drop card's words carry `data-mark-anchor`, so its marks count from the card and travel with it. Cards are dragged with pointer events (`dnd.js`), not HTML5 `draggable`, so their words stay selectable: sweeping inside a card selects, carrying the pointer past its edge picks it up.

**Marks and test data.** `grade.js` compares answers after one clean-up (`canonical`: case, spaces, punctuation, British/American spelling, numbers in words, dates), and "choose two/three" letters count in any order. A result keeps the keys it was marked with (`correctAnswers`), and every result page takes right/wrong from those, never from today's test; `reviewSitting` in `review.js` adds the question text only where the test's key is still the same. A test with fewer than 40 questions is scaled to 40 before the band is read. `validate.js` finds questions nobody can get right (no key, key not among the options, Russian letters in a key, repeated or missing numbers, broken gaps): errors block saving in every add/edit form, warnings ask first. New tests get their number through a transaction (`settings/admin/tests/shared/nextTestSlot.js`), so two admins cannot overwrite each other. After changing the engine, `functions/mockTests.js` or a test's keys run `node mock-tests/scripts/test-grade.mjs` and `node mock-tests/scripts/test-server.mjs` (examples, no Firebase needed) and `node mock-tests/scripts/check-tests.mjs` (every live test). `rescore-results.mjs --before <folder with the tests as they were>` shows what a key change does to old results and writes only with `--apply`; the first mark stays in `scoreBefore`, the date in `rescoredAt`. Take a full backup first.

### React Dashboard (`pages/dashboard/`)
Separate Vite app with React Router (route-level code splitting via `React.lazy`), Chart.js analytics, and Lucide icons. Firebase config is inlined in `src/firebase.js`. **Statistics** come from pure modules in `src/hooks/` (no Firebase, testable in node). `coverage.js` is the counting rule used everywhere: a sitting with no answers at all is not counted; one with an untouched passage/part is "unfinished" (no band, only practice of the parts that were worked on); a band needs an answer in all 3 passages or all 4 parts. `progress.js`: a skill's level is the average of its last 3 whole *mock* bands (full mock parts included; analyse mode, unfinished tests and unchecked writing are not counted), Writing's band is the AI check's overall, a skill with no result is "no band yet", never 0, and a full mock shows only "Listening + Reading" because its writing is not marked. Listening and Reading have different band tables; keep them in step with the result pages in `pages/mock/`. `mistakes.js` (`questionReport`) works out accuracy per question type, the reason for each wrong answer, accuracy per passage/part and speed; results keep only answers, so the server reads each question's type from the test document with the mock engine's own normaliser (`functions/questionTypes.js`, action `types`; the maps are cached in localStorage for a week, key `yes-question-types:v3` - raise it when the classification changes). "Choose two" letters are compared as a set, as in the tests' own grading. `components/StudentProgress.jsx` is the student's whole record (Overview / Question types / All results): `#/progress` for the student, `#/admin/students/:uid` for an admin. `#/admin/stats` (admin only, `useCenterStats.js`) shows who is online, tests per day, average bands, the hardest question types and every student. **Online now** = `presence/{uid}`, renewed every minute by the dashboard (`usePresence.js`) and the test pages (`pages/mock/engine/presence.js`); older than 2.5 minutes means offline. Reading, listening and writing results carry `timeSpent` (seconds), a full mock `listeningTimeSpent`/`readingTimeSpent`; for older mocks `coverage.js` estimates it from the attempt id. `useResults.js` reads a student's results once per visit and shares them; `src/hooks/sittings.js` reads unfinished tests from the test pages' localStorage for "Continue" on Home. `vite.config.js` builds in place with vendor chunks split; the build script wipes `assets/` first so stale hashed bundles never accumulate.

### Admin scripts (`mock-tests/`)
Firestore import/export tooling using the admin SDK + `serviceAccountKey.json` (gitignored). `mock-tests/scripts/download-doc.js <collection> <docId>` downloads any document as JSON.

## Key Files

- `config.js` — Firebase web config (gitignored; must exist locally)
- `src/first-screen.js` → `src/main.js` — how the landing starts; start here to trace data flow
- `landing.css` — the landing's own look, laid over `style.css` (tokens, header, buttons, forms, sliders)
- `functions/index.js` — All backend logic including Claude AI integration (tracked in git; secrets in `functions/.env`)
- `firestore.rules` — Firestore security rules (source of truth, deploy after editing)
- `sw.js` — Service Worker: pages always come from the server (the saved copy is for no internet), other files from the cache first, so bump the cache names when cached assets change
- **Asset versions** — the landing (`index.html` → `style.css`, `landing.css`, `lang.js`, `glass-effects.js`, `src/**`, and `VER` in `src/modules/stage/index.js` for `assets/glass/*`; `vendor/` files carry their library's version) and the mock test pages (`pages/mock/**`) load their CSS and ES modules with a `?v=` token, on the tags *and on every relative `import`*. When you change those files, bump the token everywhere in that tree (and the cache names in `sw.js`): the server sends no `Cache-Control`, so otherwise a browser can pair a new page with an old cached module — that took the reading test down once.
- `analytics.js` — Google Analytics 4 (`G-C35MNGCK4V`), loaded as `<script src="/analytics.js?v=N">` in the head of every public page (landing, dashboard with `data-spa`, mock tests and results, ai-feedback, settings/user; not `settings/admin/`). Sends nothing on localhost unless `?ga_debug=1`. Site code reports through `window.yesTrack?.(name, params)` / `yesIdentify(uid, role)` (uid only, never names or emails); the dashboard reports each `#/` route itself (`src/RouteAnalytics.jsx`). Events: `generate_lead`, `login`, `contact_click`, `test_start`, `test_complete`, `ai_feedback_request`, `study_plan_generate`. Bump its `?v=` on every page when it changes
- `firebase.json` / `.firebaserc` — Firebase project + deploy config
- `docs/SECURITY.md` — security fixes done, pending manual actions, known gaps
