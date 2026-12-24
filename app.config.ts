/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import type { ExpoConfig } from 'expo/config';

import packageJson from './package.json';

/** The app's images: replace the files in assets/brand/ to change the logo (decision D7). */
const BRAND_ASSETS = {
    icon: './assets/brand/icon.png',
    splash: './assets/brand/splash.png',
    adaptiveIcon: './assets/brand/adaptive-icon.png',
    favicon: './assets/brand/favicon.png',
    notificationIcon: './assets/brand/notification-icon.png',
} as const;

/**
 * Per-build instance configuration.
 *
 * The mobile app supports two distinct build modes (see docs/builds.md):
 *
 *   1. **Dev / preview builds** — multi-tenant. The user can switch
 *      backend at runtime via the dev server picker (saved in
 *      `expo-secure-store`). `instanceSlug` is `'dev'`.
 *
 *   2. **Production builds** — single-tenant. The instance slug + baked
 *      backend URL are passed via env vars at build time so each
 *      customer gets a uniquely identified app.
 *
 * Env vars consumed (set in EAS Build profile or `.env.local` for web):
 *   - APP_INSTANCE_SLUG  — e.g. `tpf`, `mp`, `dev` (default: `dev`)
 *   - APP_BACKEND_URL    — e.g. `https://api.tpf.example.com`
 *   - APP_SERVER_SELECTION_URL — dev picker catalog endpoint, same role as
 *      the old Capacitor app's `appConfig.server`.
 *   - APP_NAME_OVERRIDE  — optional human name shown on the home screen
 *   - APP_BUNDLE_ID      — iOS bundle id (per instance)
 *   - APP_PACKAGE_NAME   — Android package name (per instance)
 *   - APP_SCHEME         — deep-link scheme (default `tpfwb`)
 *   - APP_STORE_URL / APP_STORE_URL_IOS / APP_STORE_URL_ANDROID — store
 *      links for the update-required / update-available screens (production
 *      instance profiles only).
 *   - APP_GOOGLE_SERVICES_JSON / APP_GOOGLE_SERVICE_INFO_PLIST — Firebase
 *      files of this profile (`firebase/<slug>/…`). Set only when the files
 *      exist; a local start without them still loads the config.
 */

const slug = process.env.APP_INSTANCE_SLUG ?? 'dev';
const isDevInstance = slug === 'dev';

// Web-preview build mode: the `tpfwb-mobile-preview` image (and a local
// `expo start --web` embedded by the CMS) set APP_WEB_PREVIEW=1. It serves the
// web export under `/mobile-preview` and talks to the private backend through
// the same-origin `/mobile-preview/api` proxy. `webFrontendOrigin` is used by
// the open-on-web plugin fallback; when unset the runtime derives it from
// `window.location.origin` (preview + frontend share a host behind Traefik).
const webPreviewEnabled = process.env.APP_WEB_PREVIEW === '1' || process.env.APP_WEB_PREVIEW === 'true';
const webPreviewBaseUrl = process.env.APP_WEB_PREVIEW_BASE_URL ?? '/mobile-preview';
const webFrontendOrigin = process.env.APP_WEB_PREVIEW_FRONTEND_ORIGIN ?? null;

const config: ExpoConfig = {
    name: process.env.APP_NAME_OVERRIDE ?? (isDevInstance ? 'TPF Workbench Dev' : 'TPF Workbench'),
    slug: `tpfwb-${slug}`,
    // One home for the release version: `package.json` (an OTA update carries it).
    version: packageJson.version,
    orientation: 'portrait',
    icon: BRAND_ASSETS.icon,
    scheme: process.env.APP_SCHEME ?? 'tpfwb',
    userInterfaceStyle: 'automatic',
    assetBundlePatterns: ['**/*'],
    ios: {
        supportsTablet: true,
        bundleIdentifier:
            process.env.APP_BUNDLE_ID ?? (isDevInstance ? 'com.tpfwb.dev' : `com.tpfwb.${slug}`),
        ...(process.env.APP_GOOGLE_SERVICE_INFO_PLIST
            ? { googleServicesFile: process.env.APP_GOOGLE_SERVICE_INFO_PLIST }
            : {}),
        infoPlist: {
            ITSAppUsesNonExemptEncryption: false,
            // The purpose texts name what the permissions are for: photos, videos and recorded audio as
            // answers in forms and surveys (including a plugin's survey asking through the host).
            NSCameraUsageDescription:
                'TPF Workbench uses your camera so you can take photos and videos as answers in forms and surveys.',
            NSMicrophoneUsageDescription:
                'TPF Workbench uses your microphone so you can record audio as answers in forms and surveys.',
            NSPhotoLibraryUsageDescription:
                'TPF Workbench can read photos from your library when you attach them to forms.',
            NSPhotoLibraryAddUsageDescription:
                'TPF Workbench saves photos to your library when you download an attachment.',
            UIBackgroundModes: ['remote-notification'],
        },
        entitlements: {
            'aps-environment': 'production',
        },
        associatedDomains: process.env.APP_UNIVERSAL_LINK_DOMAIN
            ? [`applinks:${process.env.APP_UNIVERSAL_LINK_DOMAIN}`]
            : [],
    },
    android: {
        package:
            process.env.APP_PACKAGE_NAME ?? (isDevInstance ? 'com.tpfwb.dev' : `com.tpfwb.${slug}`),
        ...(process.env.APP_GOOGLE_SERVICES_JSON
            ? { googleServicesFile: process.env.APP_GOOGLE_SERVICES_JSON }
            : {}),
        adaptiveIcon: {
            foregroundImage: BRAND_ASSETS.adaptiveIcon,
            backgroundColor: '#ffffff',
        },
        permissions: [
            'CAMERA',
            'RECORD_AUDIO',
            'READ_MEDIA_IMAGES',
            'READ_MEDIA_VIDEO',
            'READ_MEDIA_AUDIO',
            'POST_NOTIFICATIONS',
        ],
        intentFilters: process.env.APP_UNIVERSAL_LINK_DOMAIN
            ? [
                  {
                      action: 'VIEW',
                      autoVerify: true,
                      data: [
                          {
                              scheme: 'https',
                              host: process.env.APP_UNIVERSAL_LINK_DOMAIN,
                          },
                      ],
                      category: ['BROWSABLE', 'DEFAULT'],
                  },
              ]
            : [],
    },
    web: {
        favicon: BRAND_ASSETS.favicon,
        bundler: 'metro',
    },
    plugins: [
        'expo-router',
        'expo-secure-store',
        'expo-localization',
        'expo-camera',
        ['expo-image-picker', { photosPermission: 'TPF Workbench accesses your photos to attach to forms.' }],
        'expo-video',
        'expo-audio',
        [
            'expo-notifications',
            {
                icon: BRAND_ASSETS.notificationIcon,
                color: '#228be6',
            },
        ],
        'expo-asset',
        'expo-image',
        'expo-sharing',
        [
            'expo-splash-screen',
            {
                image: BRAND_ASSETS.splash,
                resizeMode: 'contain',
                backgroundColor: '#ffffff',
            },
        ],
        'expo-status-bar',
        '@react-native-firebase/app',
        '@react-native-firebase/messaging',
    ],
    experiments: {
        typedRoutes: true,
        // Serve the web export under the preview path so asset URLs resolve
        // behind the Traefik `/mobile-preview` router. No-op for native builds.
        ...(webPreviewEnabled ? { baseUrl: webPreviewBaseUrl } : {}),
    },
    // Fingerprint so an OTA can move a build to a newer JS release while native
    // code is unchanged (F424).
    runtimeVersion: { policy: 'fingerprint' },
    updates: {
        enabled: true,
        url: process.env.APP_EAS_UPDATE_URL,
    },
    extra: {
        instanceSlug: slug,
        bakedBackendUrl: process.env.APP_BACKEND_URL ?? null,
        isDevInstance,
        webPreviewEnabled,
        webPreviewBaseUrl,
        webFrontendOrigin,
        storeUrl: process.env.APP_STORE_URL ?? null,
        storeUrlIos: process.env.APP_STORE_URL_IOS ?? null,
        storeUrlAndroid: process.env.APP_STORE_URL_ANDROID ?? null,
        eas: { projectId: process.env.APP_EAS_PROJECT_ID },
    },
};

export default config;
