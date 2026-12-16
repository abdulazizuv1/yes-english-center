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
| Vulnerable packages in `functions/` (5 critical, 7 high) | Updated; 8 moderate remain, they need firebase-admin 14 |
| Source folders served by the web server | `.htaccess` in `functions/`, `mock-tests/`, `docs/`, `.claude/`, `pages/dashboard/src/` |

## ⚠️ Actions required (cannot be done from code)

1. ~~Revoke the exposed Telegram bot tokens~~ — done 16 December 2026. All four
   tokens found in the git history are dead. Two of the bots had been taken over
   through them (foreign webhook, advertising in the profile) and were reset.
2. Site notices go through `@yes_callback_bot` (`TELEGRAM_BOT_TOKEN` in
   `functions/.env`). Each recipient chat (`TELEGRAM_CHAT_ID`,
   `TELEGRAM_FEEDBACK_CHAT_ID`) must have pressed Start in that bot. If notices
   stop, look for `Telegram API error` in the function logs.
3. **Deploy functions and rules** (order matters — functions first, then the site):
   ```bash
   firebase deploy --only functions --project yes-english-center
   firebase deploy --only firestore --project yes-english-center
   ```

## 🔜 Known remaining weaknesses (by design of the current architecture)

- **Client-side grading**: tests are scored in the browser and results written by the
  client, so a motivated student can still forge their own score (but no longer
  anyone else's). Real fix: a `submitTest` Cloud Function that grades server-side
  and strips answers from the test payload sent to students.
- **Signed-in students can read test answers** from the test documents (needed for
  client-side grading — same root cause as above).
- **`accessPin` is stored on the test document**, so any signed-in student can read
  it. Real fix: move PINs to an admin-only collection checked by a Cloud Function.
- **Realtime Database rules** (AI rate-limit counters) are not versioned here.
  Checked in December 2026: a student reads only their own counter, nobody writes.
