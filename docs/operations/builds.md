/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
# Builds

Audience: Operators and deployers.
Status: active.
Applies to: TPF Workbench mobile app (tpfwb-mobile).
Last verified: 2026-12-14.
Source of truth: Runtime configuration, environment variables, scripts, and deployment services.

Cloud builds use **EAS Build**. Profiles live in `eas.json`.

## Brand assets

App icon, splash, adaptive icon, favicon and notification icon are generated into `assets/brand/` from the shared master `@tpfwb/shared/brand/icon.svg` by `npm run brand:sync` (decision D297). `app.config.ts` names them once in `BRAND_ASSETS`. Do not edit the PNGs by hand; `source.sha256` records the master's hash. Sizes: `icon.png` / `adaptive-icon.png` / `splash.png` 1024×1024, `favicon.png` 48×48, `notification-icon.png` 96×96. After pinning a shared version with a new icon, run `npm run brand:sync`. See `assets/brand/README.md`.

## Profiles

| Profile | Purpose | Distribution |
| ------- | ------- | ------------ |
| `development`        | Dev client with the full Expo dev menu. | internal |
| `preview`            | Signed dev build with picker on. | internal (TestFlight / Play internal) |
| `production-{slug}`  | Per-instance signed build with backend URL baked. | store |

Trigger via the wrappers in `package.json`:

```bash
npm run build:dev:android       # development profile
npm run build:preview:ios       # preview profile
npm run build:prod:android -- --profile production-tpf  # specific instance
```

For each new TPF Workbench instance, copy the `production` template inside `eas.json`, set the env vars (slug, URL, bundle id, package name, scheme, optional universal-link domain), and build.

## Submission

```bash
npm run submit:android -- --profile production-tpf
npm run submit:ios     -- --profile production-tpf
```

Both expect `eas.json -> submit` blocks per instance. Set:
- iOS: `appleId`, `ascAppId`, `appleTeamId`.
- Android: `serviceAccountKeyPath` (Google Play Console JSON key).

## Signing

- iOS credentials are managed automatically by EAS (recommended) — first run will provision a distribution cert + provisioning profile per bundle id.
- Android: EAS generates the keystore on first build and stores it. Keep a backup.

## Versioning

- The app release version lives only in `package.json`. `app.config.ts` reads that value for Expo's `version` field and the JS bundle sends it as `X-Client-Version`.
- `runtimeVersion: { policy: 'fingerprint' }` so an over-the-air update can move a built binary to a newer JS release while native code is unchanged. A fingerprint change (native modules, app config that affects the native project) still needs a new store build.
- Production instance profiles may set `APP_STORE_URL`, or per-platform `APP_STORE_URL_IOS` / `APP_STORE_URL_ANDROID`. The runtime picks the platform URL (then the shared one) for the update-required screen and the soft-update banner. Dev, preview and the shared app have no store URL.

## OTA (EAS Update)

```bash
APP_BACKEND_URL=... eas update --branch production
```

Or via wrappers:

```bash
npm run update:prod
```

Set `APP_EAS_UPDATE_URL` in the build profile's env vars to enable OTA on built binaries (`updates.url` in `app.config.ts`). The app silently checks for updates on cold start and after foregrounding (see `native/updates.ts`).

## Store checklists

### iOS — first release

- [ ] Apple Developer Program enrolled.
- [ ] App Store Connect record created with the production `bundleIdentifier`.
- [ ] APNs key uploaded (push) — see [push-notifications.md](./push-notifications.md).
- [ ] Privacy manifest entries: NSCameraUsageDescription, NSMicrophoneUsageDescription, NSPhotoLibraryUsageDescription, NSPhotoLibraryAddUsageDescription (already in `app.config.ts`).
- [ ] App Privacy details filled in App Store Connect.
- [ ] Universal link AASA file served from `APP_UNIVERSAL_LINK_DOMAIN` (see [deep-linking.md](./deep-linking.md)).
- [ ] Screenshots for all required device sizes.

### Android — first release

- [ ] Google Play Console app created with the production `package`.
- [ ] FCM Server key uploaded to EAS (`eas credentials`).
- [ ] Permissions match `app.config.ts > android.permissions`.
- [ ] App Links: `assetlinks.json` served at `https://{domain}/.well-known/assetlinks.json`.
- [ ] Data-safety form filled.
- [ ] Internal track tested before production rollout.
