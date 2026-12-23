/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
# Push notifications

Audience: Operators and deployers.
Status: active.
Applies to: TPF Workbench mobile app (tpfwb-mobile).
Last verified: 2026-12-17.
Source of truth: Runtime configuration, environment variables, scripts, and deployment services.

End-to-end setup for Firebase Cloud Messaging on iOS and Android (D315). The app does not use the Expo push service.

## App side

`native/notifications.ts` handles the runtime:

1. On Android, creates the `default` notification channel.
2. Asks for permission (only after the person is signed in — see `providers/NativeBootstrap.tsx`).
3. On iOS, calls `registerDeviceForRemoteMessages`, then asks Firebase for the token with `getToken`.
4. Returns `{ token, platform }` (`ios` or `android`). On the web build and on a simulator the call returns `null`.
5. `providers/NativeBootstrap.tsx` stores the token in SecureStore key `tpfwb.device_token` and reports it with `services/devicesService.ts` → `POST /cms-api/v1/auth/devices`. The body holds `token`, `platform`, `app_id` (`expo-application` `Application.applicationId`, or `com.tpfwb.dev` when that is null), `app_version`, and when known `device_name` and `os_version`.
6. A later token from `onTokenRefresh` is stored and registered the same way.
7. Sign-out sends `device_token` with `POST /cms-api/v1/auth/logout`. A server switch calls `POST /cms-api/v1/auth/devices/remove` with that token first.

A tap is handled in `NativeBootstrap`: `onNotificationOpenedApp` and `getInitialNotification` read `data.url` and `data.job`. The page opens through the existing deep-link path (`openDeepLink`). When `job` is a public id the opened address gains `prompt=<job>`. The app then calls `POST /cms-api/v1/notifications/opened` with `{ job }`. A form save on that page sends the same `prompt` (`pagePrompt()` on the mobile plugin host).

The web build does not register a device (`native/notifications.web.ts` returns `null`). A real-device check of delivery is the browser-log entry PRA-3, not a CI test.

## Per-profile Firebase files

Each EAS profile (`eas.json`) sets:

- `APP_GOOGLE_SERVICES_JSON` to `./firebase/<slug>/google-services.json`
- `APP_GOOGLE_SERVICE_INFO_PLIST` to `./firebase/<slug>/GoogleService-Info.plist`

`<slug>` is that profile's `APP_INSTANCE_SLUG`. The development and default `production` profiles use slug `dev`. Each study profile (`production-tpf`, `production-unibe`, …) uses its own slug and its own Firebase project. Place the two files in `firebase/<slug>/` before `eas build`. They are gitignored; see `firebase/README.md`.

`app.config.ts` passes those paths as `android.googleServicesFile` and `ios.googleServicesFile` only when the environment variables are set. It also sets `ios.infoPlist.UIBackgroundModes` to `remote-notification` and `ios.entitlements['aps-environment']` to `production`. Plugins `@react-native-firebase/app` and `@react-native-firebase/messaging` are listed in the Expo config.

## iOS — APNs key in the Firebase project

1. Apple Developer → Certificates, Identifiers & Profiles → Keys → +.
2. Enable Apple Push Notifications service (APNs). Download the `.p8` key; note the Key ID and Team ID.
3. In **each** Firebase project that has an iOS app for that Apple team, open Project settings → Cloud Messaging → Apple app configuration and upload the `.p8` key with the Key ID and Team ID.
4. Confirm the App ID has Push Notifications. `app.config.ts` already requests the production `aps-environment` and background remote notifications.
5. One APNs key for the Apple team is enough; it is uploaded once per Firebase project, not once per EAS credential set.

## Android — the Firebase Android app

1. In the Firebase project of that profile, add an Android app whose package is the profile's `APP_PACKAGE_NAME`.
2. Download `google-services.json` into `firebase/<slug>/`.
3. The matching iOS app in the same project uses the profile's `APP_BUNDLE_ID` and supplies `GoogleService-Info.plist`.

## Registering the app's key in the CMS

The instance sends with one encrypted Firebase service-account key per app (`firebase_apps`). An admin with `admin.push.update` opens Push apps (`/admin/push/apps`) and saves:

- the app id (the same string the device sends as `app_id`, for example `com.tpfwb.dev` or `com.tpfwb.tpf`);
- the service-account JSON.

The key is stored encrypted and is never returned by a route; the list shows only a four-character hint (rule 7.10, D315). The **dev app** (server picker, profiles `development` and `production` with slug `dev`) uses the dev Firebase project and is registered under the dev app id. Each **study app** uses its own Firebase project and is registered under that study's app id. A device row records its `app_id`, so the server picks the matching key.

How the backend sends is the instance's own runbook; the mobile app only registers the token and reports a tap.

## Troubleshooting

- **No token returned in a development build** — Firebase tokens are requested on a real device. A simulator returns `null` after the Android channel is set.
- **Push works in the foreground but not in the background (iOS)** — confirm Background Modes includes remote notifications for the bundle id (`UIBackgroundModes` in `app.config.ts`).
- **Android: notification channel** — `setNotificationChannelAsync('default', …)` runs once. If you change the channel id, update `native/notifications.ts` and reinstall the app.
- **The tap opens the page without `prompt`** — `data.job` was missing or was not a UUID public id.
