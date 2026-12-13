# Unplug — Screen Time Control App (React Native + Node.js)

Gamified focus app: start focus sessions, earn coins, build streaks, climb the weekly leaderboard.

```
unplug/
  backend/   Node.js + Express REST API (JWT auth, JSON-file DB)
  mobile/    React Native (Expo) app
```

## Run the backend
```
cd backend
npm install
npm start          # http://localhost:4000
```

## Run the mobile app
```
cd mobile
npm install
# edit src/config.js -> set API_URL to your computer's LAN IP, e.g. http://192.168.1.5:4000
npx expo start     # scan QR with Expo Go
```

## Features
- Register / login (JWT)
- Focus sessions: 15/30/60/90 min, Normal or Beast mode
- Beast mode: leaving the app fails the session (double coins if you finish)
- Coins, levels, daily streaks, 7-day focus chart, weekly leaderboard
- Daily intention + list of apps you want to avoid

## Real app blocking (next step)
Expo Go can't block other apps. For true blocking build a dev client and add native modules:
- Android: UsageStatsManager + Accessibility Service overlay
- iOS: FamilyControls / ManagedSettings (Screen Time API, needs Apple entitlement)
Call them from `mobile/src/screens/Home.js` when a session starts/ends.

## Deploy
Backend runs on Render/Railway/Fly. Set `JWT_SECRET` and `PORT`. Swap the JSON DB for PostgreSQL/MongoDB for production.
