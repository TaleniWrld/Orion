# Orion

**Plan your semester from a course outline.** Import a PDF or Word file, check your continuous assessment (CA) and decide what to study next.

[Try the demo](#try-the-demo) · [Install](#install) · [Grade calculations](#reading-the-numbers) · [Private sync](docs/sync.md) · [Build](#build-and-share)

Orion works offline on Mac, Windows and the installable web app. No account is required. Sync through a private folder on your existing drive or run the optional server.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/dashboard-dark.png">
  <img src="docs/dashboard.png" alt="Semester overview with course targets, deadlines, study recommendations and topic progress">
</picture>

## Try the demo

Choose **Try interactive demo** on the welcome screen or in Settings. On any hosted copy, append `?demo` to the app URL. All screenshots here use fictional records. Calculus II appears only during the tour. Your workspace starts empty so you can add your own courses.

1. Open **Practice → Past papers**. Log a score and flag a topic.
2. Find the topic in **Study planner**, start a timer and finish the lesson.
3. Return to **Semester** to see the updated topic count. Try changing a mark and check the new target.
4. Select **Exit demo** to discard demo changes. Reloading also resets the demo.

| Plan | Study | Review |
| --- | --- | --- |
| Recurring timetable and calendar | Adaptive 7-day plan, mastery & streaks | Live CA, risk detection & analytics |
| Exam countdown and 6-week forecast | 16-week study heatmap & focus timer | Timed exam simulations & past papers |
| Degree progress & prerequisites | Offline Markdown + LaTeX notes | Automatic backups & recovery |

## Run locally

Use Node.js 22.13 or newer and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Use the same browser and address each time to see saved work.

## Install

- **Windows** — Extract `Orion-Windows.zip`. Run `Install Orion.cmd` to build a launcher with the Windows .NET Framework compiler and add Orion to Start. The launcher uses Edge or Chrome in an app window. For portable use, open `Orion.html` directly in Edge or Chrome. Keep the file path and browser profile consistent. Export a backup before changing launch methods. Build the package from source with `npm run windows`.
- **Mac** — Run `npm run mac` on macOS 15 or later with the Xcode command line tools installed. Open `output/Orion.app` in Finder. The build uses the CPU architecture of the build Mac. It bundles the web assets, uses WebKit and serves the app on loopback port 48376 while running. The ZIP in `output/Orion-mac.zip` is ad hoc signed for local testing. Public distribution requires separate signing and notarization.
- **Desktop or mobile web** — Run `npm run build` followed by `npm run preview` for a local production preview. For a phone or another computer, serve the contents of `dist/` over HTTPS. Open the site online and check **Settings** for **Available offline**. Select **Install Orion** if offered or use the browser’s install option. On iPhone or iPad, open Safari and choose **Share → Add to Home Screen**. The development server skips offline caching.
- **Native mobile wrappers (iOS & Android)** — Complete Xcode (`mobile/ios/Orion.xcodeproj`) and Android Studio / Gradle (`mobile/android/`) wrapper projects bundle `dist/` for offline use. Run `npm run build && node mobile/sync-web.mjs` after web changes. See [mobile/README.md](mobile/README.md) for signing and SDK requirements.

The eight-step tour covers outline updates, marks, timetables, reminders, widgets, study sessions, practice, sharing, sync, backups and archiving. Use the progress bars to jump to any step. Open **Guide** from the sidebar or **More** on a phone to replay it or find instructions for a specific task. Under **Settings → Appearance**, choose System, Light or Dark and pick a preset or custom accent colour. Appearance is saved separately on each device.

### Upgrading from Studyhall

Close the old Mac app before opening Orion. Both use the same local port, bundle identifier and saved workspace. For web upgrades, keep the same site address and browser profile. Your previously saved courses, files and settings use their existing storage keys. Orion can read Studyhall backups and shared course files. New sync folders use `Orion.sync.zip`. Already linked folders continue using their existing archive. The private server environment variables retain their original names for compatibility.

## Start your semester

1. Choose **Upload outline** in the sidebar. On a phone, open the menu first. Choose a PDF, DOCX, DOC or plain text file. You can also paste text.
2. Review the draft. Use the counts at the top to jump to assessments, chapters or lecturers. Expand a row to check the details, change a date or remove an incorrect match.
3. Check the CA rule, the minimum required for exam admission and the final grade target. If a field is missing, the review screen identifies suggested defaults. Check the term too, as it falls back to your setting.
4. Choose **Import course** to save the reviewed course.
5. Add projects or other deadlines with **Add entry**. Select **Add mark** to record points and the total available. Enter all planned tutorial tests so future work is included in the estimate.
6. Open **Gradebook** to see the calculation or use **What-if calculator** to try scores without changing saved marks.

**Semester** groups courses by term, flags targets at risk and shows upcoming work. The displayed average gives each course with marks equal weight. On upgrade, Orion removes the untouched example and keeps courses you have edited. Click a course to open its overview. **Contact lecturer** opens the saved directory. Email and telephone links open the relevant app on your device. Press Ctrl+K or ⌘K to search.

### How Orion reads an outline

PDF.js groups selectable text by its position on the page to rebuild rows. The Word readers unpack DOCX document XML or read the text in a legacy DOC. Pattern matching then looks for course codes, headings, contact details, dates, assessment labels and grading formulas. No language model or external parsing service is involved. Images and scanned pages need text recognition first.

If a rule requires three tests and only two have dates, the importer can add an undated third test. For weighted assessments it divides any remaining group weight evenly among entries without a specified weight. Check these assumptions, especially with multi-column tables or unusual phrasing. A missing final CA share stays unknown.

## Delete a course

Choose **Semester → My courses → Manage → Delete course**, or use **Delete course** on the course overview. Check the name before confirming. The action removes the course, its marks, study records, reminders, resources and attached files from Orion. Linked devices receive the change through sync. Use **Settings → Export backup** first to keep a copy.

Deleting your only course returns you to the first-course screen. If only archived semesters would remain, Orion identifies the term it will restore before you confirm.

## Update an existing outline

Upload the revised file and choose **Import as → Update** for the relevant course. Check the assessment matches, especially renamed tests. Choose **Skip** to ignore a row. The summary lists proposed changes and identifies existing assessments that will be kept separately. Grading rule and weight changes require a separate tick.

Existing marks, totals, personal notes, reminder overrides, completed topics and resources stay attached. New topics start unchecked. Missing rows are kept because extraction can miss information. Review renamed chapters carefully. Remove obsolete content manually after checking the revision.

## Weekly timetable

![A weekly timetable of fictional lectures, tutorials and lab sessions](docs/timetable.png)

Add a room, time, first and last date, and one or more weekdays. Select a class to skip an individual date. Restore skipped meetings from the recurring list. **Calendar → Export calendar** includes weekly recurrence and skipped dates.

## Plan your study time

![Study planner in dark mode showing the weekly time budget and recommended sessions](docs/planner.png)

- In **Chapters**, tick individual topics or a whole chapter. Link an assessment to the chapters it covers when editing it.
- In **Study planner → Availability**, set time for each day and your session length. The starting plan uses 30-minute sessions, 60 minutes per weekday, 90 on Saturday and Sunday off.
- Recommendations consider deadlines, grade impact, current CA, difficulty and unfinished topics. The planner works locally. Checking a new lesson updates its topic. Completed topics can return for review. Uncheck a session to undo it.
- Save documents and web links under **Resources**. Group them by course, chapter and category. Saved files are available offline. External websites require a connection.

**Exam countdown** ranks upcoming exams using the time left, outstanding topics, weak areas and exam target. A countdown needs a dated Exam entry. The daily pace uses calendar days. The planner fits study sessions into your availability.

**Timer** starts a configurable focus and break cycle from a planner session. Pause and resume across pages. Choose **Finish lesson** when ready to mark a lesson complete. A running timer stays on its original device.

**Widgets** shows today's plan, classes and upcoming deadlines. Pop out a compact browser window or a floating Mac panel. Use `?widgets` for a read-only view in the same browser profile.

## Practice and review

![Spaced recall with a sample question, answer and next-review intervals](docs/practice.png)

- **Flashcards** — Pick a studied topic, write a question and supply an answer. Reveal the answer before rating your recall. Again queues another try today. Hard, Good and Easy schedule increasingly long intervals, capped at a year.
- **Past papers** — Mark your work, then choose **Practice → Past papers → Log attempt** or log from a saved past paper in **Resources**. Record the date, title, score, total, weak topics and notes. Each attempt counts once toward the course’s practice average. For example, 32/50 and 40/50 give an average of 72% and a best of 80%. CA is unaffected.
- **Weak topics** — Checked topics receive a 1.9× multiplier in planner scoring and move up the exam revision list. Repeated flags do not stack. Click a flagged topic to write a flashcard. The planner ignores free-text notes. To clear a flag, edit the attempts that include it and untick the topic.
- **Archive** — Add your next term before archiving the previous one. Compare mean CA in percentage points, final marks and topic progress. Archived courses leave the active timetable, reminders and study plan until restored.

<details>
<summary>Mobile preview</summary>

<img src="docs/mobile.png" alt="Exam countdown and course overview on a narrow phone screen" width="330">

</details>

## Set reminders

Open the bell and choose one or more presets or add a custom lead time. The defaults are one day and one hour before a deadline. Set the reminder time for entries without a time of day. Override the defaults, add an exact time or disable reminders for an individual entry. Graded and missed work is skipped.

Notifications start off. Enable them explicitly and allow system notifications when prompted. On Mac, Orion submits the schedule to macOS for delivery while the app is closed. The web app checks alerts while running. For reminders when the browser is closed, use **Export upcoming with alerts** and import the resulting calendar file into an app that supports alarms. Export again after schedule changes. Calendar exports are snapshots and may include private notes.

## Share a course

Open the course from **Semester** and choose **Share course → Download course**. Review the preview before sending the `.course.json` file. It includes the course name, code, term, grading rules, chapter topics, assessment titles, dates, times, venues, totals, weights and chapter links. Check those fields for personal information.

The export excludes marks, missed status, personal goals, notes, reminders, lecturer contacts, study history and resources. A classmate can use **Upload outline** to review the shared file and import a separate copy with blank marks. **Keep backup files private.**

## Grading templates

Expand **University grading templates** in the course editor. The starting presets cover the 2026 UNAM S3512MC example and two historical examples for UNAM 33BEGS from the [2024 School of Science prospectus, p. 67](https://www.unam.edu.na/wp-content/uploads/2023/12/2024-Prospectus-School-of-Science.pdf#page=67). These are editable planning examples for specific modules or programmes. Verify the current outline for your own module.

To add another university, configure a course’s grading rule, CA threshold, exam minimum, final goal and CA share. Name the template and choose **Save current rules as template**. Individual assessment weights belong to course entries. Use a shared course file when those weights need to travel too.

## Reading the numbers

| Display | Meaning |
| --- | --- |
| Current CA | Weighted average of work marked so far. A blank is pending. An entered zero is a real result. |
| Secured CA points | Contribution to the full CA if all remaining work in the current plan earns zero. |
| Remaining target | Lowest common percentage needed across all outstanding CA items, rounded up to a tenth. Future test scores are ranked again when the rule requires it. |
| Exam needed | Score needed for the chosen final goal if the current CA holds and you qualify, subject to any independent exam minimum. |
| Final mark | Calculated once CA is complete and the exam mark is recorded. Courses with 100% CA need no exam. An unknown split leaves the final mark blank. |

The Calculus II example ranks the three major test percentages from highest to lowest and applies 40%, 20% and 10%. The average of all tutorial percentages contributes 30%. The CA admission minimum is 40%. Two missed major tests block admission. The final mark combines CA and exam equally. The example's 50% final goal is an editable planning choice.

The grader also supports the best two tests plus assignments, tests plus a presentation and quizzes, two tests plus two assignments, and individually weighted assessments. For individual weights, enter each item's share of CA. Allocate up to 100% across all coursework. An item with zero weight still appears on the schedule. Fixed formulas ignore assessment types outside their rules. Keep the final exam separate from CA.

## Import limits and data

Orion reads selectable PDF text and the main text of supported Word files. It uses patterns for common headings, tables, dates and grading formulas. Unusual layouts can produce gaps or incorrect matches. Conflicting dates and week ranges may appear in notes. Numeric dates are day-first unless written year-first. Review ambiguous dates, individual weights, attendance rules and exam conditions against the original document. Image-only scans need text recognition first. For encrypted files, use an unlocked copy.

Your courses, marks, topic progress and contacts use local storage. Study files use IndexedDB. Outline imports keep the extracted fields only. Attach the original under Resources to retain a copy. The Mac app and browser use separate storage by default. To connect them, follow the [private sync setup](docs/sync.md). Choose a private synced folder on Mac or in a browser with folder access. Wait for the drive to finish syncing before switching devices. The optional server supports one workspace per deployment. Both options have a 64 MiB limit including attachments. When Orion detects edits on both sides, it pauses for review. Use **Settings → Export backup** before switching devices, changing the site address or clearing browser data. You get a ZIP when files are attached and JSON otherwise. **Settings → Restore** asks before replacing existing data.

## Build and share

```sh
npm test
npm run build
npm run preview
```

The static site is built in `dist/` and uses relative asset URLs for project subdirectories. Serve it over HTTPS or localhost. To create two ready-to-share ZIP files, run `npm run package`.

- `output/orion-source.zip` contains the source, tests, documentation, artwork, lockfile and GitHub Actions check. Extract it into a repository to share the code.
- `output/orion-site.zip` contains the built website. Extract it on a static host. The included GitHub Actions check runs tests and builds the site without deploying it.

The public example contains no real lecturer contacts. A developer can optionally keep a local directory in `src/contacts.private.js` exporting an array of contacts for development. The production build and source archive exclude this file. The public sample data lives in `src/semester.js`. Keep private data out of those public files.

## Orion logo

Orion uses [Iris (C2)](public/app-icon.svg) in glacier blue on midnight navy. Choose Glacier in Settings → Appearance for the matching theme. Custom accents change the sidebar mark and keep the launcher icon in its original colours. To regenerate the web, Mac and Windows icons, run `npm ci --prefix windows` and then `node windows/icons.mjs` from the project root. Rebuild the app packages afterwards.

## Checks

The Node suite covers grading, imports, revised outlines, calendar recurrence, archives, spaced review, exam priorities, attachment backups and concurrent writes to the sync server. Run `npm test` to reproduce it. On Mac, run `output/Orion.app/Contents/MacOS/Orion --smoke-test` after building for an isolated WebKit check.

## Code map

- `src/pdf.js` and `src/word.js` read documents. The website and Mac app load the readers on demand. Windows embeds both readers to work offline.
- `src/import.js` and the `import-*.js` modules assemble an editable draft.
- `src/grades.js` handles grade calculations and score targets.
- `src/portability.js` validates backups and exports calendar entries.
- `src/semester-tools.js` and `src/study-plan.js` compute progress, adaptive missed-session rescheduling, mastery weights, goals, streaks and heatmap activity.
- `src/insights.js` and `src/insights-view.jsx` provide academic risk detection, recovery advice, 6-week workload forecasts and performance analytics.
- `src/degree.js` and `src/degree-view.jsx` track degree credits, core/elective modules, graduation requirements and cycle-checked prerequisite pathways.
- `src/notes.js` and `src/notes.jsx` implement the offline Markdown + KaTeX math editor (`html: false`, `trust: false`).
- `src/recovery.js` and `src/recovery-view.jsx` manage automatic IndexedDB recovery snapshots with deduplicated attachment blobs.
- `src/academics.js` handles timetable recurrence, spaced reviews, archives and exam priorities. `src/revision.js` preserves course history across imports.
- `mobile/` contains the native iOS (Xcode / SwiftUI / `WKURLSchemeHandler`) and Android (Kotlin / Gradle / `WebViewAssetLoader`) offline wrapper projects and `sync-web.mjs`.
- `src/sync.js`, `src/drive.js`, `macos/Drive.swift` and `server/sync.js` handle version checks and transfers.
- `src/sharing.js` defines the transferable course fields. `src/resource-store.js` handles attachments and backups.
- `src/reminders.js` computes alert times. `macos/` contains the Swift host and native notification support.
- `scripts/service-worker.js` caches the production app and local document readers. Vite generates a versioned cache from the build.
- `tests/` contains Node tests with synthetic document fixtures. Third-party notices are in `public/third-party.txt`.
