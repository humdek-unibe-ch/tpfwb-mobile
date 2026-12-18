/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
# Add a new TPF Workbench instance

Audience: Developers extending the system.
Status: active.
Applies to: TPF Workbench mobile app (tpfwb-mobile).
Last verified: 2026-12-17.
Source of truth: Runtime code and the established patterns it follows.

Each customer gets their own production-grade build profile (`production-{slug}`), bundle id, package name, deep-link scheme, and store listing. This is how a single codebase ships as N apps.

## 1. Pick the instance slug

Slug rules: lowercase, kebab-case, no spaces, ≤ 12 chars (so it composes safely with `com.tpfwb.{slug}` and `tpfwb-{slug}://`). Example: `tpf`, `unibe`, `mp`.

## 2. Add the EAS build profile

Edit `eas.json`, add a `production-{slug}` block under `build`. The Firebase file paths use the same slug:

```json
"production-{slug}": {
    "extends": "production",
    "channel": "production-{slug}",
    "env": {
        "APP_INSTANCE_SLUG": "{slug}",
        "APP_NAME_OVERRIDE": "{Pretty Name}",
        "APP_BACKEND_URL": "https://api.{slug}.example.com",
        "APP_BUNDLE_ID": "com.tpfwb.{slug}",
        "APP_PACKAGE_NAME": "com.tpfwb.{slug}",
        "APP_SCHEME": "tpfwb-{slug}",
        "APP_UNIVERSAL_LINK_DOMAIN": "app.{slug}.example.com",
        "APP_GOOGLE_SERVICES_JSON": "./firebase/{slug}/google-services.json",
        "APP_GOOGLE_SERVICE_INFO_PLIST": "./firebase/{slug}/GoogleService-Info.plist"
    }
}
```

And a matching submit block:

```json
"production-{slug}": {
    "android": {
        "serviceAccountKeyPath": "./secrets/play-{slug}.json",
        "track": "internal",
        "releaseStatus": "draft"
    },
    "ios": {
        "appleId": "...",
        "ascAppId": "...",
        "appleTeamId": "..."
    }
}
```

## 3. Firebase files for this profile

This study app has its **own** Firebase project (D315). The shared development app keeps the `dev` project; do not reuse those files for a study.

1. Create or open the Firebase project for `{slug}`.
2. Add an Android app with package `com.tpfwb.{slug}` and download `google-services.json` to `firebase/{slug}/google-services.json`.
3. Add an iOS app with bundle id `com.tpfwb.{slug}` and download `GoogleService-Info.plist` to `firebase/{slug}/GoogleService-Info.plist`.
4. Upload the Apple team's APNs `.p8` key in that Firebase project (Project settings → Cloud Messaging).
5. Register the study app on the instance's Push apps screen (`/admin/push/apps`): app id `com.tpfwb.{slug}` and the project's service-account JSON. The key is stored encrypted and is never returned.

`eas.json` already points `APP_GOOGLE_SERVICES_JSON` and `APP_GOOGLE_SERVICE_INFO_PLIST` at those paths. The files stay out of git (`firebase/{slug}/` is gitignored). See [../operations/push-notifications.md](../operations/push-notifications.md).

## 4. Apple side (iOS)

- App Store Connect → My Apps → +.
- Bundle ID: `com.tpfwb.{slug}` (matches `APP_BUNDLE_ID`).
- Capabilities: Push Notifications, Associated Domains.
- Apple Developer → Identifiers → ensure your team owns the matching App ID.
- For push: the APNs Auth Key lives in the study's Firebase project (section 3), not in EAS credentials.
- For universal links: serve the AASA file at `https://app.{slug}.example.com/.well-known/apple-app-site-association` listing `TEAMID.com.tpfwb.{slug}`.

## 5. Google side (Android)

- Google Play Console → Create app.
- Package name: `com.tpfwb.{slug}`.
- Settings → Service Account → create or reuse, save the JSON to `./secrets/play-{slug}.json` (gitignored).
- For push: Firebase Cloud Messaging on the matching package; the sending key is the Firebase service account registered in the CMS (section 3), not an EAS push credential.
- For app links: serve `https://app.{slug}.example.com/.well-known/assetlinks.json` with the SHA-256 from `eas credentials -p android`.

## 6. Build

```bash
EAS_BUILD_PROFILE=production-{slug} npm run build:prod:android -- --profile production-{slug}
EAS_BUILD_PROFILE=production-{slug} npm run build:prod:ios     -- --profile production-{slug}
```

## 7. Submit

```bash
npm run submit:android -- --profile production-{slug}
npm run submit:ios     -- --profile production-{slug}
```

## 8. Submission checklist (per instance)

### Pre-build

- [ ] Backend URL reachable from public internet (TLS valid, no self-signed certs).
- [ ] CMS has a `home` page accessible to anonymous + authenticated users.
- [ ] CMS auth pages (`login`, `register`, `validate`, `resetPassword`, `twoFactorAuth`, `profile`) exist with the correct keywords.
- [ ] After pinning a `@tpfwb/shared` version with a new icon, run `npm run brand:sync` so `assets/brand/` has the five PNGs (named by `BRAND_ASSETS` in `app.config.ts`).
- [ ] `firebase/{slug}/google-services.json` and `firebase/{slug}/GoogleService-Info.plist` are in place for this profile.
- [ ] The study app id and Firebase key are saved on Push apps.

### iOS

- [ ] App Store Connect record created with the production bundle ID.
- [ ] Privacy details filled (camera, microphone, photo library, location if used).
- [ ] APNs key uploaded in this study's Firebase project.
- [ ] AASA file served from the universal-link domain.
- [ ] Screenshots: 6.7", 5.5", iPad 12.9" — all required sizes.
- [ ] Reviewer notes mention test credentials and the expected entry flow.

### Android

- [ ] Play Console app created with the production package name.
- [ ] Data Safety form filled honestly.
- [ ] Service account JSON saved + path correct in `eas.json`.
- [ ] Study Firebase files present for this package.
- [ ] App Links: `assetlinks.json` served + `pm verify-app-links` passes.
- [ ] Internal track tested by ≥ 1 person before promoting to production.
- [ ] Content rating questionnaire submitted.

### Both

- [ ] Push notification end-to-end test on a real device.
- [ ] Deep-link end-to-end test (custom scheme + universal/app link). Links of validate and reset carry only the token.
- [ ] Login + logout + refresh test.
- [ ] OTA update tested by publishing to the matching channel and confirming the binary picks it up.
- [ ] Run `npm run typecheck && npm run lint` clean.

## 9. Hand-off

Once the first build is in the store:

- Move the service account JSON out of the dev's machine into the team's secret manager.
- Add the slug to your monitoring dashboards.
- Document the instance-specific quirks (custom CMS pages, third-party integrations) under `docs/instances/{slug}.md`.
