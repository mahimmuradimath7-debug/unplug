<div align="center">
  <img src="mobile/assets/icon.png" width="88" height="88" alt="Unplug Logo" />
  <h1>Unplug</h1>
  <p><strong>Android-first screen-time control &amp; deep focus app built with Expo SDK 58, native Kotlin, and Node.js + SQLite.</strong></p>
</div>

---

## Screenshots

<table>
  <tr>
    <td align="center">
      <img src="docs/screenshots/01-onboarding.png" width="200" alt="Onboarding" /><br />
      <sub><b>Onboarding</b></sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/02-login.png" width="200" alt="Login" /><br />
      <sub><b>Sign In</b></sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/03-focus.png" width="200" alt="Focus Setup" /><br />
      <sub><b>Focus &amp; Stakes</b></sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/08-timer.png" width="200" alt="Active Timer Ring" /><br />
      <sub><b>Live Focus Ring</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/screenshots/04-stats.png" width="200" alt="Stats & Weekly Chart" /><br />
      <sub><b>Stats &amp; 7-Day Chart</b></sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/05-quests.png" width="200" alt="Quests & Badges" /><br />
      <sub><b>Quests &amp; Badges</b></sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/06-leaderboard.png" width="200" alt="Weekly Leaderboard" /><br />
      <sub><b>Leaderboard &amp; Tiers</b></sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/07-apps.png" width="200" alt="Apps & Blocking Rules" /><br />
      <sub><b>Apps, Limits &amp; Schedules</b></sub>
    </td>
  </tr>
</table>

---

## Features

- **Onboarding Baseline Assessment**: Captures current daily screen time, top distractions, and target daily goal before first sign-in.
- **Native Android App Blocking (`unplug-blocker`)**:
  - Real-time app detection via Android `AccessibilityService` (`UnplugAccessibilityService.kt`) with full-screen countdown blocking overlay (`BlockerOverlay.kt`).
  - Daily app usage tracking & open-count checks via `UsageStatsManager` (`UsageTracker.kt`), plus **Today Screen Time vs Daily Goal** progress bar.
  - Per-app daily time caps & open-count caps, recurring **Work Hours** & **Bedtime Lock** schedules, and **Mindless Scrolling** awareness notifications.
- **Focus Sessions, Beast Mode & Coin Stakes**:
  - Timestamp-based countdown timer persisted across restarts, backgrounding, and offline completion (with automatic sync queue).
  - Strict **Beast Mode** (2× coins, locks early cancellation, ~5s grace period via `AppState`).
  - Optional coin stakes (win 2× staked coins on completion; forfeit on failure).
- **Gamification & Social Accountability**:
  - Timezone-aware daily streaks, XP, levels, tier progression (`Bronze` → `Silver` → `Gold` → `Platinum` → `Diamond`), quests, badges, and redeemable reward perks.
  - Weekly tiered leaderboard with top-3 podium and **Friends & Family** groups with invite codes and shared group focus sessions.

---

## Project Structure

```text
unplug/
  backend/                           Node.js + Express + SQLite API
    server.js                        Auth, focus sessions, rules, gamification, groups, /health
    db.js                            better-sqlite3 schema & migrations
    logic.js                         Timezone streaks, XP/coin/tier logic, timer calculations
    tests/server.test.js             Jest + Supertest unit & integration tests
  mobile/                            Expo SDK 58 (React Native 0.88 + TypeScript + Expo Router)
    app/                             File-based routes (onboarding, login, Focus/Stats/Ranks/Apps tabs)
    src/                             Theme tokens, Reanimated UI components, API & native bridge
    modules/unplug-blocker/          Local Kotlin Expo Module (UsageStats + Accessibility + Overlay)
    plugins/withUnplugBlocker.js     Config plugin injecting Android permissions & AccessibilityService
  docs/screenshots/                  UI screenshots shown above
  render.yaml                        Render deployment Blueprint for backend/
```

---

## Run Locally

### 1. Backend (`backend/`)
```sh
cd backend
npm install
npm test      # Run Jest + Supertest suite
npm start     # Starts API on http://localhost:4000
```

### 2. Mobile & Android Studio (`mobile/`)
```sh
cd mobile
npm install
npm run typecheck
npx expo lint
npx expo start
```

To open and run the native Android build in **Android Studio**:
```sh
cd mobile
npx expo prebuild --platform android
```
Then open `mobile/android` in Android Studio, connect a USB device or start an emulator, click **Run ▶**, and grant **Usage Access**, **Accessibility Service**, and **Display over other apps** inside the **Apps** tab.

---

## Deploy

- **Backend**: Configured via [render.yaml](render.yaml) (`healthCheckPath: /health`). Set `JWT_SECRET` in Render environment variables.
- **Android APK (EAS)**: Configure EAS and run `npx eas-cli build -p android --profile preview` inside `mobile/` (uses [eas.json](mobile/eas.json)).
