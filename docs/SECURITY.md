# Security Notes — YES English Center

Status of the July 2026 security cleanup, plus the actions that still need a human.

## ✅ Fixed in code (this repo)

| Issue | Fix |
|---|---|
| 3 Telegram bot tokens hardcoded in client JS (`fullMock.js`, `writing/test.js`, `Feedback.jsx`, `callback.js`) | All notifications now go through Cloud Functions (`sendTestNotification`, `submitContactForm`); tokens live in `functions/.env` only |
| Firestore rules only existed in the console | `firestore.rules` + `firestore.indexes.json` are now in the repo and deployed via `firebase deploy --only firestore` |
| Test content (incl. answers and `accessPin`) publicly readable without login | Rules now require auth for all test collections |
| Any signed-in student could read/overwrite/delete anyone's results | Results: create own only, read own (or staff), update/delete admin-only |
| Students could set `role: "admin"` on their own user doc | Self-updates may not touch `role`; create/delete admin-only |
| `feedbacks` (rendered on the landing page) writable by any signed-in user — stored-XSS vector | Writes now admin-only |
| `functions/index.js` was gitignored (no backend version history) | Tracked in git; secrets moved to `functions/.env` (still ignored) |
| cPanel deploy copied `mock-tests/` (answer JSONs) and `functions/` source to the public web root | `.cpanel.yml` now removes them after copy |

### December 2026

| Issue | Fix |
|---|---|
| Student-written text (name, answers) printed as HTML on staff result pages — stored XSS | Escaped on every result page; rules only accept the student's own sign-in email as the name |
| Any signed-in student could overwrite, delete or list files in Storage | `storage.rules`: admin-only, except the student's own profile picture |
| Anyone could create an account through the public Firebase API | Sign-up switched off; signed-in functions also require a `users` profile |
| Any student could list all users' names and emails | Own profile only; lists are for staff |
| Daily Plan bot linked to any account by its email | One-time link from the dashboard |
| AI endpoints accepted documents of any size and fetched any image link | Size caps; only images from our own bucket |
| Vulnerable packages in `functions/` (5 critical, 7 high, 8 moderate) | Updated, firebase-admin 14; `npm audit` finds none (23 December) |
| Any signed-in student could read a test's answers and its PIN | Only staff read the test documents; the `mockTest` function hands a test out without them and checks the PIN itself, at most 10 wrong ones in 10 minutes |
| A student could write their own score | `mockTest` marks the answers and writes Reading, Listening and full mock results; the rules refuse them from a browser |
| The full mock's Telegram notice printed whatever scores it was sent | Read from the saved result |
| Source folders served by the web server | `.htaccess` in `functions/`, `mock-tests/`, `docs/`, `.claude/`, `pages/dashboard/src/` |

## ⚠️ Actions required (cannot be done from code)

1. ~~Revoke the exposed Telegram bot tokens~~ — done 16 December 2026. All four
   tokens found in the git history are dead. Two of the bots had been taken over
   through them (foreign webhook, advertising in the profile) and were reset.
2. Site notices go through `@yes_callback_bot` (`TELEGRAM_BOT_TOKEN` in
   `functions/.env`). Each recipient chat (`TELEGRAM_CHAT_ID`,
   `TELEGRAM_FEEDBACK_CHAT_ID`) must have pressed Start in that bot. If notices
   stop, look for `Telegram API error` in the function logs.
3. **Deploy order** when tests or their marking change: functions, then the site
   (cPanel), then the rules, when nobody is in a test:
   ```bash
   firebase deploy --only functions --project yes-english-center
   # cPanel: Update from Remote, Deploy HEAD Commit
   firebase deploy --only firestore:rules --project yes-english-center
   ```
   The rules must not go first: the previous version of the site reads the tests itself.
4. **The GitHub repository is public**, and its history still holds the answer
   keys of tests 1–10 (`mock-tests/data/`, removed later). Making it private
   needs a deploy key for cPanel first, which pulls from it.

## 🔜 Known remaining weaknesses (by design of the current architecture)

- **A student can hand in an empty test, read the answers in the review and sit
  it again.** The empty attempt stays in their results, and staff see it.
- **The time spent on a test** is measured by the page and could be changed.
- **Essays** are written from the browser (they have no key): a student could
  change the word count or the time, but not a band.
- **Realtime Database rules** (AI rate-limit counters) are not versioned here.
  Checked in December 2026: a student reads only their own counter, nobody writes.
