/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
# Brand assets

One home for the app's native images (decision D7). Replace these five files to change the logo; `app.config.ts` `BRAND_ASSETS` names them:

| File | Used as |
| --- | --- |
| `icon.png` | Expo app icon |
| `splash.png` | Splash screen image |
| `adaptive-icon.png` | Android adaptive icon foreground |
| `favicon.png` | Web favicon |
| `notification-icon.png` | Expo notifications plugin icon |

The repository does not hold the image files yet (native app images are pending, D15). Add the five PNGs here when a native build needs them; do not scatter copies under other paths.
