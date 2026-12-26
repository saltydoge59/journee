# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/), and this
project adheres to [Semantic Versioning](https://semver.org/).

## [1.15.2] - 2026-12-26
### Changed
- The Delete Trip dialog now matches the New Trip and Edit Trip ones.

## [1.15.1] - 2026-12-26
### Fixed
- The Edit Trip dialog now matches the New Trip one, with a single picker for the trip's dates. Its contents no longer run off the right edge on phones.
- The date picker in both dialogs shrinks to fit narrow phones.

## [1.15.0] - 2026-12-26
### Added
- Swipe between photos in the full-screen viewer, and swipe up or down to close it. Swiping stops at the first and last photo; the arrows still loop round.

## [1.14.3] - 2026-12-26
### Fixed
- A deleted photo disappears from the day and the full-screen viewer as soon as you confirm. Before, it stayed until the server answered, and in the viewer until the next photo had loaded. If it can't be deleted, it comes back with a message.
- Closing the viewer while a photo is being deleted no longer makes it open again.

## [1.14.2] - 2026-12-26
### Fixed
- Messages such as "Photo deleted." close on time even if you touch them. Before, tapping one could leave it, and every message after it, on the screen.

## [1.14.1] - 2026-12-25
### Fixed
- A trip's day list no longer says "Nothing recorded" for days that haven't loaded yet. They show as loading, or as "Not loaded" with "Try again" if they can't be fetched and aren't saved on the device.

## [1.14.0] - 2026-12-25
### Changed
- A day saved on the device now opens straight away to read, instead of a loading screen while the server is checked for newer text. The corner reads "Read only · checking for changes…" until it answers, or for 5 seconds at most, then you can edit.

## [1.13.1] - 2026-12-25
### Fixed
- Opening the app or a day on a connection that isn't really working no longer shows a blank page for several seconds. A loading animation shows until your journal opens.
- A day's photos now show "Loading…" with placeholder tiles while they're being fetched, instead of looking as if the day has none. Photos already saved on the device show straight away, and each one pulses until it appears.
- If a day or its photos can't be loaded and aren't saved on the device, the page says so and offers "Try again". Before, the day stayed blank.
- A day that isn't saved on the device now opens on a slow connection even when the server takes more than 5 seconds to answer.

## [1.13.0] - 2026-12-22
### Added
- The Trips page shows how many of your photos are saved for offline, such as "Saving photos for offline · 120 of 477 photos", then "All 477 photos saved for offline". Offline it says how many are on the device, and if the device runs out of room it says so.
- Offline, a photo that isn't on the device yet shows "Not saved on this device" instead of a broken image. It loads again once you're back online.

### Fixed
- Photos are now saved for offline every time the app opens, whichever page it opens on, and saving picks up where it stopped after a lost connection or when the app is reopened. Before, it started only from the Trips page and stopped for good if interrupted, so most photos could be missing offline. On iPhone this matters most: an app added to the Home Screen has its own storage, separate from Safari, and saves its own copy.

## [1.12.0] - 2026-12-21
### Added
- Journee now works without a connection, on the Android app and in a browser, once you've used it online at least once on that device. Your trips, every day's entries and their photos are saved on the device in the background whenever the app is open online, and read from there when you're offline.
- Write and edit day entries offline. Entries are saved on your device first, then sent to the server, so your title, location and text are kept if you lose your connection, even if you close the app, and are sent automatically once you're back online. Until then the status in the corner reads "Saved on this device", then "Saved". The day and the trip's day list show your latest text straight away, even before it has synced.
- Add photos to a day while offline. They're kept on the device, shown on the day with a "Waiting to upload" label, and uploaded once you're back online, including after closing the app. You can remove one before it's sent.
- A line under the menu says when you're offline. Things that need a connection are hidden or say so while offline: adding, editing or deleting a trip, deleting a photo, Ask, and the account menu (so you can't sign out offline and lose work that hasn't been sent).
- After an update, a message offers to reload into the new version. Until then the app keeps running the version you have open.
- On iPhone or iPad in a Safari tab, a one-time note suggests adding Journee to the Home Screen, since Safari may clear a website's saved data after a week without a visit.

### Changed
- When the same day has been saved from two devices, the most recent edit is kept. An older save that was waiting to be sent no longer overwrites newer text.
- A day's text now opens even if its photos can't be loaded.
- Photos you add online go through the same queue, so one that fails to upload over a weak connection is retried on its own instead of waiting for you to tap Retry. Sending the same photo twice after a dropped connection doesn't store or add it twice.
- A photo you upload is kept for offline straight away, without downloading it again.
- Signing out removes your saved trips and photos from the device, but keeps any writing and photos that haven't reached the server yet. They're sent the next time you sign in.

## [1.11.4] - 2026-12-17
### Fixed
- The Trips page no longer flashes "No trips recorded yet." while your trips are loading. It shows a loading animation instead: a paper plane flying a dotted route. With reduced motion turned on, the route stays still.
- If your trips can't be loaded, the page now says so and offers "Try again", instead of claiming you have no trips.

## [1.11.3] - 2026-12-17
### Changed
- The New Trip dialog now has rounded corners on every screen size. On phones it previously had square corners.

## [1.11.2] - 2026-12-17
### Fixed
- Deleting a trip now takes you straight back to your trips, with a short "Trip deleted." message, instead of waiting on a "Redirecting..." message first. The Delete button reads "Deleting…" while it works, and if it fails the message says the trip couldn't be deleted.

## [1.11.1] - 2026-12-17
### Fixed
- On iPhone, the status bar no longer stays red after an error message (such as a failed photo upload) goes away.

## [1.11.0] - 2026-12-17
### Added
- Swipe a message away to dismiss it: up on a phone, where messages appear at the top of the screen, or right on a larger screen, where they appear bottom-right. A short swipe springs back.

## [1.10.0] - 2026-12-17
### Added
- A photo that fails to upload now stays in the day's photo grid, dimmed, with "Failed · Retry" over it. Tap it to try again, or tap the × to remove it. A retry picks up where it failed, so a photo that uploaded but didn't save isn't uploaded twice. Failed photos are kept until you leave or reload the page.

## [1.9.1] - 2026-12-17
### Fixed
- When a photo can't be added, the message now says which step failed (preparing, uploading with the file size, or saving) and why, instead of only "Try again". Files picked with "Add photos" that aren't recognised as images now show a message instead of being skipped silently.

## [1.9.0] - 2026-12-17
### Added
- A day's photos are now ordered by when they were taken, earliest first, using the time your camera saved in the photo. Photos without one (screenshots, edited or downloaded images, and photos added before this version) go after the dated ones, in the order you added them. A new upload drops straight into its place in the grid.

## [1.8.3] - 2026-11-30
### Fixed
- Ask answers now show formatting such as headings, bold text, lists and tables, instead of raw markdown symbols like "##". Longer answers that cover several days or places can now be split into headings and bullet points; short answers stay as plain sentences.

## [1.8.2] - 2026-11-29
### Fixed
- Ask answers about a place now stay on that place. Asking about Tarragona no longer brings in days from other stops on the same trip, while nearby places and days whose notes mention it are still included.
- Ask understands questions about dates ("where was I between 26 and 29 Oct?") and answers from those days only.
- Answers no longer include bits of the journal's internal line format, like "[15 Nov 2026 | Day 28]".
- Day cards under an answer no longer show days from unrelated trips (e.g. 1 Apr when the answer said 11 Apr), and now appear when the answer writes dates like "July 28, 2025".

## [1.8.1] - 2026-11-29
### Fixed
- Days without a title are named "Day 1", "Day 2" and so on again, both on the day page and in the trip's day list, instead of "Untitled".

## [1.8.0] - 2026-11-28
### Added
- Ask now keeps your chats. Past conversations are listed in a sidebar (a history button on mobile), each with a short AI-written title, and you can reopen, continue, or delete them.
- Each chat has its own link, so going back from a day card returns you to the conversation.

### Fixed
- Answers write dates like "3 Apr 2025", and the dates now match your logs. Previously a date could be off by a day.
- Day cards under an answer now show only the days that answer mentions.

## [1.7.0] - 2026-11-28
### Added
- **Ask**: a new chat page (in the navigation bar) where you can ask questions about your own travel logs, like "When did I go to Kyoto?". Answers come only from what you've written, name the trip and date, and stream in as they're written.
- Each answer shows cards for the days it used. Tap one to open that day's log.

## [1.6.0] - 2026-11-28
### Removed
- The Snapspot map page and its link in the navigation bar.
- Automatic location lookup for uploaded photos. Photos now save straight away without waiting on a location guess.

## [1.5.0] - 2026-11-27
### Changed
- Adding a trip now happens in a dialog on the Trips page instead of a separate page. The dialog closes as soon as you hit "Add Trip" and the new trip appears straight away with a "Saving…" label while it finishes in the background.
- If saving fails, the trip is removed from the list and a "Retry" button reopens the dialog with what you'd entered.
- Picking a trip name you already use is caught in the dialog before anything is saved.

### Removed
- The separate `/add_trip` page.

## [1.4.3] - 2026-11-27
### Fixed
- On phones, scrolling to the bottom of a long page no longer scrolls the whole page a little before the content scrolls (a "double scroll" caused by the mobile address bar).

## [1.4.2] - 2026-11-27
### Fixed
- Opening a day and leaving without changing anything no longer marks it as "Untitled day" on the trip's day list.

## [1.4.1] - 2026-11-27
### Fixed
- A photo is no longer lost when its location can't be worked out. It's saved without a location instead, and only photos with a location appear as pins on the Snapspot map.

## [1.4.0] - 2026-11-27
### Changed
- The day page is now the editor, Notion-style. Instead of opening a pop-up to edit, you click the title, the location, or the text and type. Everything saves automatically, and a quiet "Saving… / Saved" shows top right.
- The formatting toolbar is gone. Select text to get bold, italic, underline, strikethrough, link, text colour, heading and quote. Text colour is now a choice of red, blue or green (picked to read well in light and dark mode), plus a reset to the default colour, instead of a free colour picker. Enter now starts a new paragraph, and a "+" on empty lines adds headings, bullet lists, quotes and dividers.
- A day's photos now show at the end of the entry as a grid of small square thumbnails (3 across on phones, 4 on larger screens), instead of a row of framed prints.
### Added
- Add photos with the "+" tile at the end of the grid, or by dropping or pasting them anywhere on the page. Each photo appears as a placeholder right away and fills in when its upload finishes.
- Delete a photo from the full-screen viewer, after a confirmation. It also disappears from the map.
### Fixed
- Black or near-black text from older entries was invisible in dark mode. It now shows in the normal text colour there.
### Removed
- The pencil button and the edit pop-up / drawer.

## [1.3.2] - 2026-11-27
### Fixed
- On phones, a day's title and location in the trip's day list were squeezed into one line and cut short. The location now sits under the title, so each gets the full width, and the day number and spacing take less room. Larger screens keep the location on the right.

## [1.3.1] - 2026-11-27
### Fixed
- Deleting a trip now also deletes its day logs and photos. Before, they were left behind, so a new trip with the same name inherited them and got duplicate rows per day. That made a day's title and location show up on other days in the day list.
- The day list now matches logs to days by day number instead of list position, so trips that already have leftover rows display correctly.

## [1.3.0] - 2026-11-27
### Added
- The trip's day list now shows each day's location (the one set in the day editor) on the right of the row, so you can see where you were on which day at a glance. This replaces the hover-only "open →" hint.

## [1.2.4] - 2026-11-13
### Fixed
- Default trip cover now comes from the environment's media base (local R2 in dev, custom domain in prod) instead of a hardcoded legacy `r2.dev` URL.

## [1.2.3] - 2026-11-13
### Fixed
- Local dev (`npm run dev`) now actually shows uploaded images. `/media/*` requests were served the app's `index.html` instead of reaching the worker's media route, because `run_worker_first` only covered `/api/*`. Production was unaffected (it serves images from the R2 custom domain).

## [1.2.2] - 2026-11-13
### Changed
- Photo uploads on a day's log now run in parallel instead of one at a time, and each photo's location lookup and upload happen at the same time.
- Photos and cover images are resized on your device (longest edge 2048 px, JPEG) before upload, so phone photos upload much faster. Files the browser can't decode (e.g. HEIC in Chrome) are uploaded unchanged.

## [1.2.1] - 2026-11-12
### Fixed
- Opening the app while already signed in now goes straight to your trips instead of showing the landing page's Sign In button.

## [1.2.0] - 2026-11-12
### Added
- Edit a trip's start and end dates from the pencil button on the trip page. Entries and photos stay on their day number (Day 1 stays Day 1 with its new date). Making the trip longer adds empty days. Making it shorter is blocked if a removed day still has a log entry or photos.

### Changed
- `npm run dev` now builds with `--mode development`, so local builds don't pick up `.env.production`.
- `@radix-ui/react-dismissable-layer` is pinned to a single copy via `overrides` (and `@radix-ui/react-dialog` bumped to 1.1.4). Separate copies made dialogs block clicks on popovers opened inside them.

## [1.1.0] - 2026-08-17
### Added
- Local media rendering: `worker/routes/media.ts` serves uploaded images straight from the Miniflare-emulated R2 binding at `/media/*` in local dev, so `npm run dev` now renders uploaded photos/backgrounds end-to-end with zero real infrastructure. `PUBLIC_BASE` was replaced with a `MEDIA_PUBLIC_BASE` Worker var (`/media` locally, `https://journee-media.curteisyang.uk` in prod) instead of a hardcoded URL.

### Changed
- `npm run dev` now runs the full Workers runtime (`vite build && wrangler dev`) with local D1/R2/Workers AI bindings, replacing the old plain-Vite dev server. `npm run preview` removed — `dev` absorbed its role.
- R2 media now served from the custom domain `journee-media.curteisyang.uk` instead of the R2 public dev URL, in both prod and local-dev URL generation.

### Fixed
- Upload route no longer hardcodes the R2 public dev domain, which had drifted out of sync after the bucket was moved behind a custom domain.

## [1.0.0] - 2026-08-17
### Changed
- Migrated the entire app from Next.js 15 (App Router) + OpenNext to Vite + React Router + a Hono API worker, deployed directly via `wrangler`. The app was already a client-only SPA with zero server-side data fetching, so this removes a full SSR framework it wasn't using — `npm run dev` now runs with real local D1/R2/Workers AI bindings and hot reload in one command (`@cloudflare/vite-plugin`), replacing the previous three-mode dev/preview/preview:remote split.
- All 6 API routes ported from Next `route.ts` handlers to Hono routes (`worker/routes/*.ts`) using `@clerk/hono`.
- All 9 pages ported from Next App Router to `react-router-dom`.
- Fonts (Source Serif 4, Special Elite, JetBrains Mono) now self-hosted via `@fontsource` instead of `next/font`.
- `npm run dev` → `vite`, `npm run build` → `vite build`, `npm run preview(:remote)` → `vite build && wrangler dev(--remote)`, `npm run deploy` → `vite build && wrangler deploy`.

### Removed
- Next.js, `@clerk/nextjs`, `@opennextjs/cloudflare`, `eslint-config-next`, and all of `src/app/` (the old Next pages/API routes) — fully superseded by the Vite/Hono port.
- `npm run lint` — no replacement ESLint config exists yet now that `eslint-config-next` is gone; flagged as a gap, not silently dropped.

## [0.3.2] - 2026-08-16
### Fixed
- Trips/day logs and photos wouldn't load for any trip whose name contained `&` (e.g. "Guangzhou & Guilin"). The `trip_name` query param was getting corrupted before reaching the `/api/logs` and `/api/photos` route handlers — Next/OpenNext's server-side URL re-parsing was splitting on the literal `&` inside the value. Fixed by base64url-encoding `trip_name` before it's placed in the query string, since base64url output can't contain characters that are ever treated as URL/query delimiters.

## [0.3.1] - 2026-08-16
### Changed
- `npm run dev` now runs with Turbopack (`next dev --turbo`) for faster dev server startup and route compilation.
- Replaced the MUI-based range slider (day selector on `/snapspot`) with a Radix UI slider, matching the rest of the app's shadcn/Radix component pattern.

### Removed
- Unused dependencies with zero remaining imports: `@coreui/coreui`, `@coreui/react`, `@tabler/core`, `primereact`.
- Duplicate animation library `motion` (superseded by `framer-motion`, already used throughout the app).
- `@mui/material`, `@mui/icons-material`, `@emotion/react`, `@emotion/styled` — no longer needed after the slider swap.

## [0.3.0] - 2026-08-15
### Added
- Photo lightbox viewer on the day detail page: click any photo to view it full-screen with keyboard/click prev-next navigation.
- Per-photo upload status (uploading/done/error) shown inline during photo mounting.
- `npm run dev` script restored for fast UI-only iteration (see CLAUDE.md for when to use it vs. `npm run preview`).
- Web app manifest (`public/manifest.webmanifest`) and app icons, enabling the site to be installed as a standalone app.
- Android app distribution via Trusted Web Activity wrapper (sideloaded APK, not on Play Store) — see `android/README.md` to rebuild.

### Changed
- Redesigned the app's visual identity to a "Field Almanac" theme: aged-paper palette, ink-glyph day states, ruled ledger day grid, specimen-mounted photo styling, and a serif/typewriter/mono type system replacing the previous shadcn defaults and indigo-purple gradient accents. Applied consistently across trips, dates, day detail, editor, navbar, landing, and Clerk sign-in/sign-up.
- Reworked the day-editing flow so title, location, entry text, and photo uploads all autosave — removed the separate manual "Upload" and "Save Changes" buttons in favor of a single "Done" action.
- Replaced the bare file `<input>` cover-photo pickers (add trip, edit trip cover) with a themed drag-and-drop picker that shows a live thumbnail preview.
- Fixed the mobile trips list being clipped behind the bottom navigation bar.
- Fixed horizontal overflow/scrollbar on trips, dates, and day pages caused by `w-screen`/`h-screen` ignoring scrollbar width — switched to `w-full`/`h-full` within a flex layout instead.

## [0.2.0] - 2026-08-15
### Changed
- Geolocation API (`/api/geo`) now runs on Cloudflare Workers AI instead of the Google Gemini API

### Removed
- Google Gemini API dependency (`@google/generative-ai`, `NEXT_PUBLIC_Gemini_API`)

## [0.1.0] - 2026-08-15
### Added
- Cloudflare D1 database for trips, logs, photos, and users
- Cloudflare R2 bucket for image storage
- Cloudflare Workers deployment via OpenNext

### Changed
- Client-side Supabase calls replaced with server-side Next.js API routes

### Removed
- Supabase dependency (client SDK, keys, and secrets)
