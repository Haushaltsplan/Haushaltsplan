---
name: omnia-android-whoop
description: >-
  Build-, Keystore- und Bluetooth-LE-Workflows für die Omnia Android Capacitor-App
  und die Whoop-BLE-Begleitapp. Laden bei Arbeiten an android/, capacitor*.ts,
  whoop-app/, lib/omnia-native/ oder Bluetooth/APK-Skripten.
---

# Omnia Android & Whoop BLE

## Architektur & Doku
- Haupt-App: `capacitor.config.ts`, `android/`, `lib/omnia-native/` → Details in `docs/OMNIA-NATIVE-ANDROID.md`
- Whoop-App: `capacitor.whoop.config.ts`, `whoop-app/` (eigenes Git-Repo, in `.gitignore`) → Details in `docs/OMNIA-WHOOP-BLE.md`
- Lokale Debug-APKs (`*.apk`, `Omnia-debug.apk`) sind gitignored und nur fürs Sideloading gedacht.

## Wichtige NPM-Skripte
- **Omnia Haupt-App:** `npm run cap:sync`, `npm run cap:open`, `npm run omnia:keystore`, `npm run omnia:install`, `npm run omnia:android`
- **Whoop-App:** `npm run whoop:bootstrap`, `npm run whoop:sync`, `npm run whoop:open`, `npm run whoop:android`, `npm run whoop:apk`, `npm run whoop:install`

## Regeln
- Vor Android-Builds immer zuerst die aktuelle Doku in `docs/OMNIA-NATIVE-ANDROID.md` bzw. `docs/OMNIA-WHOOP-BLE.md` prüfen.
- Keine Keystore-Dateien, Zertifikate oder APKs committen.
- Bei Änderungen an Auth-Deeplinks auch `components/omnia-auth-deeplink.tsx` und `lib/supabase-auth-idb-storage.ts` prüfen.
