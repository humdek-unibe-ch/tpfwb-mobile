/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
<!--
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
-->
# TPF Workbench Mobile Documentation

Audience: Mobile developers, technical operators, build maintainers, and AI coding agents.
Status: active.
Applies to: TPF Workbench Expo/React Native mobile app (`tpfwb-mobile`).
Last verified: 2026-12-23 (i18next removed; `I18nProvider` still matches the language); 2026-12-21 (guest language follows the device locale; visitor labels are system texts).
Source of truth: Mobile source code, `AGENTS.md`, shared package contracts, and backend API schemas.

Navigation entrypoint for the mobile documentation, organized by audience and purpose per the Documentation Rules in `AGENTS.md`. The root [../README.md](../README.md) is the short overview and quick start.

## Documentation map

| Folder | Use for |
| --- | --- |
| [developer/](developer/index.md) | Architecture, auth bootstrap, daily workflow, plugins, styling, and engineering best practices. |
| [operations/](operations/index.md) | Setup, server selection, EAS builds/releases, push notifications, and deep-linking runbooks. |
| [cookbook/](cookbook/index.md) | Step-by-step recipes for adding styles, components, APIs, instances, and shared-type updates. |
| [user/](user/index.md) | Non-technical orientation to the app for end users and operators. |

## Developer

| Doc | Purpose |
| --- | --- |
| [developer/architecture.md](developer/architecture.md) | High-level diagrams, request flow, and layers. |
| [developer/auth-bootstrap.md](developer/auth-bootstrap.md) | Server restore, auth persistence, refresh, direct reloads, and live updates. |
| [developer/development.md](developer/development.md) | Day-to-day workflow, scripts, debug tools, and conventions. |
| [developer/best-practices.md](developer/best-practices.md) | Do/don't list and performance/accessibility notes. |
| [developer/plugins.md](developer/plugins.md) | How the mobile app consumes TPF Workbench plugins. |
| [developer/mobile-preview.md](developer/mobile-preview.md) | The `tpfwb-mobile-preview` web image: build mode, embed contract, boot flow, in-container proxy, curated plugin bundling, and live-reload dev. |
| [developer/styling/cms-classes.md](developer/styling/cms-classes.md) | The `css_mobile` allow-list and remap pipeline. |
| [developer/styling/mantine-tokens.md](developer/styling/mantine-tokens.md) | Mapping Mantine semantic props to HeroUI/Uniwind. |
| [developer/styling/component-pattern.md](developer/styling/component-pattern.md) | The four-file split and when single-file is fine. |

## Operations

| Doc | Purpose |
| --- | --- |
| [operations/setup.md](operations/setup.md) | Install, prerequisites, and first run on web/iOS/Android. |
| [operations/server-selection.md](operations/server-selection.md) | Multi-tenant strategy: dev picker vs baked URL, Expo Go and LAN setup. |
| [operations/builds.md](operations/builds.md) | EAS Build profiles, signing, store submission, and OTA updates. |
| [operations/push-notifications.md](operations/push-notifications.md) | Firebase Cloud Messaging on iOS and Android, per-profile files, CMS keys. |
| [operations/deep-linking.md](operations/deep-linking.md) | Custom scheme, universal links, app links, and tests. |

## Cookbook

| Doc | Purpose |
| --- | --- |
| [cookbook/add-style.md](cookbook/add-style.md) | Add a CMS style end-to-end for web and mobile. |
| [cookbook/add-component.md](cookbook/add-component.md) | Add a non-style component. |
| [cookbook/add-api.md](cookbook/add-api.md) | Add a `/cms-api/v1/*` endpoint. |
| [cookbook/update-shared-types.md](cookbook/update-shared-types.md) | Bump shared types in lockstep with web. |
| [cookbook/add-instance.md](cookbook/add-instance.md) | Add a new TPF Workbench customer instance. |

## Texts, language and errors

- **System texts.** Every built-in word of the app (buttons, empty states, alerts, the update screens) is a `mobile.*` system text. [`providers/SystemTextsProvider.tsx`](../providers/SystemTextsProvider.tsx) reads `GET /cms-api/v1/texts/mobile` once per server and language (sync tag `texts`), and components call `useSystemText()(key, params)`. A key the answer lacks falls back to the generated English default of `@tpfwb/shared` (`resolveSystemText` in [`services/systemTexts.ts`](../services/systemTexts.ts)). `I18nProvider` keeps the locale match and does not load i18next. `__tests__/unit/noBuiltInLabels.test.mjs` fails on a new English literal in the converted screens.
- **Filled labels.** Lists, selects, radios and entry tables draw the labels the server filled for the language (`label`, column and choice labels). List option cells draw `row.labels[field]` when the server sent one, else the stored code. Empty list labels stay `""` and the app draws the matching `mobile.form_list.*` / `mobile.data_view.*` text. The app keeps no locale map of its own; a missing label shows the field name or code.
- **Language on requests.** On boot, `I18nProvider` matches the device (or stored) locale to `GET /languages` (`matchLanguage` in [`services/languageService.ts`](../services/languageService.ts): exact locale, then the same base, else `isDefault`) and stores the language id. That `languageId` (in `stores/languageStore.ts`) goes with every visitor request (not `/admin/`) as `language_id`, sign-in and the system texts included (`withVisitorLanguage` in `services/apiClient.ts`). A later pick in the account menu replaces it. The id lives in memory, so a full page reload on web matches the locale again.
- **Error display.** `error` of an answer is a code and is never shown; the app shows `message` (already in the person's language), and field errors come from `data.errors[]`. See `apiErrorText` in [`services/authFailure.ts`](../services/authFailure.ts) and `describeFormFailure` in [`services/formResults.ts`](../services/formResults.ts).
- **Update screens.** The 426 blocking screen and the soft-update banner read `data.texts` from the server; their fallback is the English of the nine `mobile.update_*` system texts ([`services/clientUpdate.ts`](../services/clientUpdate.ts), `CLIENT_UPDATE_TEXT_SYSTEM_KEYS`).
- **Plugins.** A mobile plugin reads its own system text through `host.text('<pluginId>.<key>', params)` (plugin API 0.6.0, `IMobileHostServices.text` in `@tpfwb/shared`); an unknown key returns the key.

## Conventions

- Every active doc starts with the metadata block (`Audience`, `Status`, `Applies to`, `Last verified`, `Source of truth`).
- Filenames use lowercase kebab-case; this file (`README.md`) is the only uppercase docs entrypoint, and subfolder indexes are `index.md`.
- Source code, configuration, and tests are the source of truth. When a doc conflicts with the code, the code wins and the doc is corrected.
