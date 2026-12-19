# Blood Donation — Admin Dashboard v2

React + Vite + TypeScript operations console running against the **same backend and
MongoDB** as the mobile app. Light and dark themes, ⌘K / Ctrl+K command palette,
live counters and a real-time support inbox.

## Run it
```bash
cp .env.example .env      # set VITE_API_URL to your backend
npm install               # adds socket.io-client (new in v2)
npm run dev
```
Backend: no new npm packages. Start it as usual; the new routes are mounted automatically.

## What's new in v2
| Area | What you get |
|---|---|
| **Live support** | Real-time inbox (Socket.IO): instant incoming messages, typing indicator, unread badges, assign to a teammate, priority, tags, internal staff-only notes, saved replies, resolve/reopen, start a chat with any user, response-time stats. Replies reach the user's open Help Center instantly. |
| **Users** | All accounts (seekers + donors): search, filters, detail drawer, message, send notification, sign out of all devices, **ban/unban** (blocks login and every API call), staff notes, sessions list. |
| **Dashboard** | Live operations board (requests waiting, past alert window, users online, chats waiting), KPIs, charts, attention list, activity. |
| **Content** | Pages (English + Urdu RTL editor), launch popups (schedule, audience, frequency, live preview), Our Heroes (photo upload), review moderation. |
| **Push broadcasts** | Audience builder (everyone / donors / seekers, blood group, city) with live recipient count, phone preview, background delivery, history with reach. |
| **App control** | Feature switches with rollout %, **maintenance mode**, minimum/latest app version + force update (public `GET /app-config`), support contacts, on/off switch for in-app support chat. |
| **Shell** | Collapsible sidebar with permission-aware nav + live badges, alert bell, theme toggle, global search. |

All other screens (donors, requests, verification, directories, regions, analytics, SEO, security, privacy, fraud, health, backups, team, audit log, settings) keep working and inherit the new design.

## Roles
Screens and actions respect the backend permissions (`support_inbox`, `manage_donors`, `send_broadcasts`, `manage_content`, `edit_settings` …). The server enforces them — hiding a button is only a convenience.

## Notes
- Maintenance mode answers every non-admin request with HTTP 503 `{code:"MAINTENANCE_MODE"}`. The current mobile app shows that as a generic error; read `/app-config` at launch if you want a friendly screen.
- Version gate (`minAppVersion`, `forceUpdate`) is published at `/app-config`; the mobile app needs to read it to act on it.
- Banning a user revokes their sessions, hides their donor profile, and blocks login. Lifting a ban does **not** re-list the donor — reinstate from the Donors page.

---

## v2.1 — added in the second round

| Area | What you get |
|---|---|
| **Support calls** | Users tap **Call Support** in the app's Help Center; every available agent's dashboard rings (any page), the first to answer wins, audio is WebRTC in the browser. Agent availability switch, missed-call list, call history, outcome + notes, response stats. Needs the `support_calls` permission. |
| **Chat monitor** | Read any donor↔seeker conversation (each view is audit-logged), automatic scanning for personal chat, phone/WhatsApp sharing, links, money requests and abuse (English + Roman Urdu), flagged-message queue, warn / restrict chat / ban / remove message, your own keywords, auto-warn and auto-restrict for repeat offenders. Needs `monitor_chats`. |
| **Directories** | Search, status tabs (verified / pending / suspended), edit **every** field, approve, suspend with reason (owner is notified), restore, delete, bulk actions. |
| **Team & roles** | Custom roles with a permission checklist and matrix, change roles, suspend/reactivate, reset password, sign out everywhere, remove, per-member activity and sessions. |
| **Stability** | A page that errors now shows a message with *Try again* instead of a blank screen. |

### Testing calls
- Browser must allow the **microphone**; use `http://localhost` or HTTPS.
- The app needs a **development build** (react-native-webrtc doesn't run in Expo Go), same as the existing user-to-user calling.
- Without a TURN server, calls work on the same network or open networks; set `EXPO_PUBLIC_TURN_*` / the backend TURN variables for mobile data.

### Mobile app changes (v2.2)
Only the **Contact Us** page gained anything: two new buttons at the top — **Live with us 24/7** (opens the new `app/support-chat.tsx`, real-time chat with your support team) and **Call us** (opens `app/support-call.tsx`). Nothing else on that page, or on Help Center, was changed. Translations for the new labels were added in English and Urdu.

---
## v2 upgrade — what's new in the dashboard
- **Notifications** (`/notifications`): persistent feed, live toasts, sound, desktop alerts, per-category in-app/email preferences. The top-bar bell now shows this feed plus the "Needs attention" counters.
- **Email center** (`/email`): SMTP settings (test connection / test email), editor + live preview for every email in English and Urdu, staff alert emails, delivery log.
- **Community** (`/community`): members, reviews, Our Heroes and organisations at a glance.
- **Reviews** (Content › Reviews): approval queue, reject with reason, edit wording, public reply, hide, delete, bulk actions.
- **Our Heroes** (Content › Heroes): search, filters, featured, manual order, categories, bulk actions.
- **App control › Community**: switch reviews on/off, require approval, show/hide Our Heroes.
- **Live pages**: Dashboard, Verification queue, Blood requests, Users, Donors, Reviews, Heroes and Community refresh themselves when data changes (`src/context/useLiveRefresh.ts`).

Requires the upgraded backend (see `ADMIN_UPGRADE_NOTES.md` there). No new npm packages were added.
- **New visual design** (`src/styles/pro.css`, loaded after `theme.css`): frosted top bar, gradient sidebar with glow active state, pill tabs, refined cards/buttons/inputs/tables, sticky table headers, page transitions. Every page picks it up; light and dark mode both supported.
- **Redesigned home**: hero header with live status, quick actions (permission-aware), KPI cards with icons + sparkline, Community pulse and System status panels.
- **Rebuilt screens**: Donors (search, filters, **pagination** — it previously showed only the first 20), Blood requests (pagination, donor/posted columns), Verification queue (reject-reason dialog instead of a browser prompt, confirm, filters, wait-time warnings), Settings (sections, auto-save, validation), Popups (phone preview, status filters, duplicate, **Show again to everyone**).
- **CSV export** on Users, Donors, Blood requests, Reviews and the email log — exports every page of the current filter (up to 5,000 rows), safe against spreadsheet-formula injection.
- **Live support (agent workspace)**: queue chips with counts (All open / Mine / Unassigned / Urgent / Unread / Resolved), live **wait-time (SLA) timers** (green < 5 min, amber < 15, red 15+), "longest waiting first" sorting, bulk Take / Urgent / Resolve, one-click **Take it**, **Send & resolve**, **`/` saved replies** with `{name}` `{firstName}` `{agent}` variables, per-chat **draft saving**, keyboard shortcuts (press `?`), tab-title unread counter, copy buttons, tag suggestions and **transcript export**.
- **Support calls (agent console + softphone)**: availability, **microphone test**, hourly call chart, team leaderboard, **missed-call callback queue** (Message / Notify / Handled), and a richer call drawer with timeline and caller history. The call panel now shows **caller context** (phone, blood group, call history, open chat), a **mic level meter**, **connection quality**, **live notes that auto-save**, minimise, shortcuts (M = mute, Alt+E = end) and a faster wrap-up with outcome + topic chips.
- **Sidebar**: Reviews, Our heroes and Popups & banners now have their own menu entries.
- **Speed**: every page is now a separate, lazily-loaded chunk (`src/lazyPages.ts`) — the dashboard no longer downloads all ~35 screens before the first one appears; menu items start loading on hover; vendor libraries are split into long-cached chunks (`vite.config.ts`); web fonts no longer block first paint; images lazy-load. Live updates are coalesced (`src/ui/schedule.ts`): typing events no longer trigger requests, bursts of events become one refresh, refreshes are rate-limited and paused while the tab is hidden, and identical simultaneous GETs share one network request. If a tab is left open across a new deploy, it reloads once automatically to pick up the new build.

