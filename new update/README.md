# Unplug mobile (Expo SDK 58)

```
npm install
# edit src/config.ts -> API_URL (use an HTTPS URL for builds)
npx expo start
npx expo-doctor
```
- Expo Go from the store may not support SDK 58 yet. If so use a development build:
  `npx eas-cli build -p android --profile development`
- APK: `npx eas-cli build -p android --profile preview`
- Works with the existing `backend/` API unchanged.
