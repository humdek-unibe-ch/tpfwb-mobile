/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
# Firebase files per build profile

Each EAS profile loads two client files from `firebase/<slug>/`, where `<slug>` is that profile's `APP_INSTANCE_SLUG`:

| Profile | Slug | Files |
| --- | --- | --- |
| `development`, `production` | `dev` | `firebase/dev/google-services.json`, `firebase/dev/GoogleService-Info.plist` |
| `preview` | `preview` | `firebase/preview/google-services.json`, `firebase/preview/GoogleService-Info.plist` |
| `production-tpf` | `tpf` | `firebase/tpf/google-services.json`, `firebase/tpf/GoogleService-Info.plist` |
| `production-unibe` | `unibe` | `firebase/unibe/google-services.json`, `firebase/unibe/GoogleService-Info.plist` |

The Android file comes from the Firebase project of that app: Project settings → Your apps → the Android app whose package is the profile's `APP_PACKAGE_NAME` → download `google-services.json`.

The iOS file comes from the same Firebase project: the iOS app whose bundle id is the profile's `APP_BUNDLE_ID` → download `GoogleService-Info.plist`.

The development and default production profiles use the **dev app** Firebase project. Each study profile uses **its own** Firebase project (D315, the SelfHelp 1 model). The APNs key of the Apple team is uploaded in every iOS Firebase project that sends to that team.

Place the two files in the folder of the slug before `eas build`. They are not committed: `.gitignore` keeps `firebase/*/` out of git and leaves this README.

`app.config.ts` sets `android.googleServicesFile` from `APP_GOOGLE_SERVICES_JSON` and `ios.googleServicesFile` from `APP_GOOGLE_SERVICE_INFO_PLIST` only when those environment variables are set. The EAS profiles set them to the paths above.
