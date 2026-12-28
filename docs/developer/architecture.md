/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
# Architecture

Audience: Developers and technical operators.
Status: active.
Applies to: TPF Workbench mobile app (tpfwb-mobile).
Last verified: 2026-12-24 (a changed retry is saved with version 1, F810); 2026-12-23 (a sheet mounts `TrueSheetProvider` so a bottom-sheet option list opens above the sheet; `I18nProvider` matches the language without i18next); 2026-12-22 (form `submission_key` and `record_exists`; password reset signs out; system texts only; a guest's language follows the device locale, F617; list rows draw option labels beside codes; the public history draws `before_label` / `after_label` / `value_label` before the stored code, D341).
Source of truth: Runtime code, configuration, and tests in this repository.

How the mobile app, backend, and shared package fit together.

A page the person may not see answers **404** (same as a missing page). A guest sees "Page not found" with a **Login** button that carries the page as `redirect`; they are never auto-sent to login. A signed-in person gets **Back to home**.

## High-level diagram

```mermaid
flowchart LR
    subgraph backend [Symfony Backend]
        api["/cms-api/v1/*"]
        jwt[JWT Service]
        pages[PageService mode-aware]
        cond[ConditionService platform var]
        forms[FormController]
        db[(MySQL)]
        api --- jwt
        api --- pages
        api --- forms
        pages --- cond
        pages --- db
    end

    subgraph shared [tpfwb-shared]
        sharedRegistry[Typed style registry]
        sharedTypes[Per-style + page + auth types]
        sharedApi[Endpoint catalog]
        sharedTokens[Mantine token tables]
        sharedCond[JSON-Logic evaluator]
        sharedAllow[Tailwind allow-list]
        sharedAssets[resolveAssetUrl]
    end

    subgraph mobile [tpfwb-mobile]
        api_client[axios + JWT + X-Client-Type/Version]
        secure[expo-secure-store refresh]
        picker[Dev server picker]
        aclsse[Mercure SSE direct subscribe]
        router[Expo Router + deep links]
        renderer[BasicStyle dispatcher]
        themeMap[Mantine -> HeroUI tokens]
        uni[Uniwind Tailwind v4]
        heroui[HeroUI Native v1]
        previewWeb[Expo Web preview]
    end

    backend <-->|Bearer + X-Client-Type/Version| api_client
    sharedRegistry --> renderer
    shared --> api_client
    api_client --> renderer
    api_client --> aclsse
    aclsse --> renderer
    renderer --> router
    renderer --> themeMap
    themeMap --> heroui
    heroui --> uni
    api_client --> secure
    picker --> api_client
```

## Request flow

```mermaid
sequenceDiagram
    participant App
    participant Store as expo-secure-store
    participant API as Symfony /cms-api/v1
    App->>API: POST /auth/login (email, password)
    API-->>App: 200 { access_token, refresh_token, user }
    App->>Store: write refresh_token
    App->>API: GET /pages/by-keyword/home (Bearer + X-Client-Type + X-Client-Version)
    API-->>App: 200 page tree (mobile-filtered; may include X-Client-Update)
    App->>API: GET /pages/by-keyword/x (expired access)
    API-->>App: 401
    App->>API: POST /auth/refresh-token
    API-->>App: 200 access_token (rotated refresh_token)
    App->>Store: write rotated refresh_token
    App->>API: GET /pages/by-keyword/x (retry)
    API-->>App: 200
    App->>API: GET /pages/resolve?path=/hidden (guest, no access)
    API-->>App: 404
    Note over App: Error screen "Page not found" with Login (never auto-sent to login)
```

## Layers

1. **Providers** (`providers/`) — `ErrorBoundary`, `ServerProvider`, `QueryProvider`, `I18nProvider`, `SystemTextsProvider`, `ThemeProvider`, `AuthProvider`, `SessionSyncProvider`, `ActivityProvider`, `NativeBootstrap`. Composed by `AppProviders.tsx`. They run in this order so that auth restore waits for the configured base URL before any protected page/menu work is enabled. `ActivityProvider` sits after `SessionSyncProvider` so it sees the signed-in user. It starts one activity session per app run (`session_id` from `expo-crypto` `randomUUID()`), queues page views and marked clicks only while user data says the person is tracked, flushes `tpfwb.activity.queue` every 30 seconds and when the app goes to the background (`services/activityService.ts`). The app shows only `mobile.*` system texts (`useSystemText()` / `systemTextOf()` / `currentSystemText()`); `I18nProvider` keeps the locale and the matched language id; it does not load i18next. A guest's language is chosen from the device locale (`expo-localization`, or the stored locale): `I18nProvider` loads `GET /languages` through `useLanguages()`, then `matchLanguage` takes an exact locale, else the same base (`de` of `de-CH`), else the row marked `isDefault`, and stores that language id so visitor requests send `language_id`.
2. **Stores** (`stores/`) — Zustand: `serverStore` (URL), `authStore` (access token + user), `languageStore` (locale + available languages).
3. **Services** (`services/`) — typed wrappers around the API: `apiClient.ts` (singleton axios; always sends `X-Client-Type: mobile` and `X-Client-Version`), `clientHeaders.ts`, `clientUpdate.ts` (426 blocking state and soft-update hint), `pageService.ts`, `formsService.ts`, `authService.ts` (login, 2FA, register, forgot-password, complete-validation), `pluginManifestService.ts`, `syncEventsService.ts`, `devicesService.ts` (Firebase device register and remove, notification opened), `activityService.ts`, `realtimeHost.ts`, `pageNavigation.ts` / `navigationUtils.ts` (in-app page navigation and menu helpers; formerly under `components/shell/`), `languageService.ts`, `secureStore.ts`. This is the API layer (rule 1.4c): the only place that may call `fetch`, import the axios default, or call `getApiClient()`. Add a new backend request here (AGENTS "Add an API Request"), then wrap it in a hook if the UI needs it. Plugin host UI adapters are injected from `providers/NativeBootstrap.tsx` so `pluginHostServices.ts` imports no component.
4. **Hooks** (`hooks/`) — TanStack Query wrappers: `usePageContent`, `useLanguages`, `useFormSubmit`; `useAclEventStream` opens Mercure through `syncEventsService`.
5. **Renderer** (`components/renderer/`) — `PageRenderer` walks the page tree, runs `{{field}}` interpolation, and dispatches each section to a registered style component via `BasicStyle`. It never evaluates a `condition`: the backend already removed the sections that fail it. `UnknownStyle` and `DebugWrapper` give safe fallbacks.
6. **Styles** (`components/styles/`) — One folder per CMS style group (layout, typography, media, interactive, forms, composite, auth). The map from `style_name → React component` lives in `components/styles/index.ts`.
7. **Native** (`native/`) — Expo modules: notifications, deep links (`deepLinks.ts` calls `services/pageNavigation`), permissions, audio recorder, OTA updates.

### Layer rules (ESLint)

`eslint.config.js` blocks `tpfwb/layers/*` enforce rule 1.4c at severity `error` (part of `npm run lint -- --max-warnings=0`):

| Rule | Applies to | Forbids |
| --- | --- | --- |
| No network outside `services/` | `app/`, `components/`, `hooks/`, `providers/`, `stores/`, `native/`, `config/`, `constants/`, `styles/` | a call of `fetch` / `window.fetch` / `globalThis.fetch`; the default import of `axios`; importing `getApiClient` from `@/services/apiClient` (and relative spellings). Named `AxiosError` / `isAxiosError` and type imports from `axios` stay allowed. |
| Lower layers import no component | `services/`, `stores/`, `native/` | any import from `@/components/*` or a relative `components/` path. |

A violation message names rule 1.4c and says how to fix it (add a wrapper in `services/`, or move the shared piece out of `components/`).

**Exception list:** empty (task `2026-12-08-architecture-cleanup` part 3). Do not add a new exception; fix the break instead.

`fetch` inside `services/` (for example `pluginHostServices.ts`) is allowed: that folder is the API layer.

## Forms

A React Native `Modal` (the record sheet of a list, and a page opened as a sheet) lies above the root portal. `ModalPortalProvider` inside that Modal mounts a named HeroUI `PortalHost` for dialog and popover lists, and a `TrueSheetProvider` so a bottom-sheet option list portals inside the Modal. Without that provider the web build draws the TrueSheet under the Modal and a pointer cannot choose an option.

`FormUserInput` keeps one `submission_key` per opened form (`services/submissionKey.ts`, `Crypto.randomUUID()` of `expo-crypto` when Metro can load it). `formsService` / `formRequests` send it on `POST /forms/submit`. A lost answer, a 5xx or `409 submission_in_progress` keeps the key; a success makes a new one. If the first try was stored and the values changed, the form saves them as an update with `expected_version` 1, the version a create writes (`changeOfCreated()`), never the version the repeat answered: when someone else changed the record in between, the server answers `409 stale_version`, their change is kept and the form keeps the typed values. `409 record_exists` becomes `{ kind: 'exists' }` in `formResults.ts`; the form shows `mobile.form_user_input_hooks.record_exists`, keeps the typed values, and the next save updates that record.

A password reset ends every session on the server. `ResetPassword` then signs out and opens login with `passwordChanged=1`; `Login` shows `mobile.profile.password_changed_sign_in`.

## Page rendering pipeline

The backend decides which sections a user sees: `ConditionService` removes a section whose `condition` fails for the signed-in user before it builds the payload. The app does not evaluate a condition again — the device would use other inputs (no user groups, its own clock, a locale string) and could hide what the server chose to show. With `debug=1` the backend keeps a failed section and adds `condition_debug`, which `DebugWrapper` shows.

For every section in the tree:

1. **Interpolation** — every `{{field}}` placeholder is resolved via `replaceCalcedValues` against the page's value map.
2. **Class string** — `buildSectionClasses(section)` parses `css_mobile`, runs each token through the shared allow-list + remap, and joins the survivors. Unsupported tokens are dropped + warned in `__DEV__`.
3. **Theme props** — the unprefixed portable semantic fields (`size`, `color`, `radius`, `spacing`, `variant`) are mapped to HeroUI props by the helpers in `styles/`.
4. **Render** — the registered HeroUI Native impl receives `{ section, values }`. Children (when present) are recursively rendered through `<Children>`.

## State + cache

- TanStack Query with `createAsyncStoragePersister` persists page caches across cold starts. Query keys include server URL and auth scope so anonymous/stale data cannot satisfy logged-in menu/page requests after a reload.
- Everything cached for the user is emptied together on logout, server switch and a rejected refresh (`clearAuthSession({ clearQueries: true })` → `services/clientCaches.ts`): the query cache (memory and persisted) **and** the `expo-image` disk and memory caches, which hold downloaded restricted assets. Image, video and audio requests carry the bearer token through `useAssetSource`; see [auth-bootstrap.md](./auth-bootstrap.md).
- **Entry lists** (`entry-form-list`, `data-view`, in `components/styles/composite/FormList/`) read `GET /lists/{section_id}/state` with the list's own `<key>.*` query. Each row carries `values` (stored codes) and `labels` (option labels in the visitor's language); `cellOf` (`FormList.logic.ts`) draws the label when it is present, else the value. A version, a comparison and a restore preview of the public history keep the stored code in `before`, `after` and `value` and, for an option field, add `before_label`, `after_label` and `value_label` in the visitor's language (D341); `FormListChanges` and `FormListHistory` draw the label when it is present, else the code. `field_label` is the list's column label in the same language, so the history query keys carry the language too. A text field of a style the editor left empty arrives as `null` and the app draws a system text; no style has an English default. One changed field and many changed fields are two texts (`mobile.list.fields_changed_one`, `mobile.list.fields_changed_many`). Empty list labels (`add`, `search`, `empty`, `export`, `confirm_delete`, `not_found`) stay `""` and the app draws the matching `mobile.form_list.*` or `mobile.data_view.*` system text. An `entry-form-list` **is** the form when `list.form_section_id` equals the list section id: inputs are its direct children, create/edit draw through `FormUserInput` with `section_id = <list id>` (`resolveListFormSection` in `FormList.logic.ts`). A foreign `data_table` or a `data-view` has no form (`form_section_id` null). The rows are the records of one person at one moment, so their query roots (`form-list`, `form-list-history`; `services/formListQueryKeys.ts`) are never written to storage, carry the server, account, language and page in their key, are removed on logout, server switch and a rejected refresh, and are read again when the groups of the person change. A refusal (sign-in expired, access revoked) hides cached rows; another failed refresh keeps them with a notice. The state of a list (page, search, sort, filters, open record) lives in the screen and is set by the route or deep-link parameters of its key (`RouteParamsContext`), not by a navigation entry per keystroke. A `data-view` with the `custom` layout carries the record layout the server already filled with each record's values (`rows[].sections`); `FormListTemplateRows` draws those sections with `BasicStyle` and `listDrawing()` (`FormList.logic.ts`) picks table, cards or template, so the phone never resolves record tokens itself. The server also decides, record by record, which of those sections a record has (a section can depend on the record's own values, on the visitor and on the page's route parameters): `rowTemplateSections(row)` hands over exactly the sections the row carries, and the phone never reads or evaluates a condition (`__tests__/fixtures/form-list-row-conditions.json` is the fixture the backend, the web renderer and the app share). The page's declared route parameters (`page.route_params`, handed down as `values.page_route_params`) travel with the list read (`route[name]=value`) and are part of the cache key, because a record template can read `{{route.record_id}}`; the last part of every list key says whether the draft of the page (`preview`) or the published page was read, so rows of the other version never stand in while a list loads. Every write (save, delete, quick action, restore) and every history read carries `preview` when the person looks at the draft (`hooks/useWritePreview.ts`, the same policy as the page read) and names the version of the record it acts on. A file of an earlier version is read with the session (`GET /lists/{section}/records/{record}/versions/{version}/files/{field}`, access = history access), kept in the app cache and opened with the system share sheet (`services/formListFileDownload.ts`; `expo-file-system` and `expo-sharing`); the cache folder is emptied with the other client caches on logout and server switch.
- Auth state is in-memory (`accessToken`) + SecureStore (`refresh_token`) so a phone reboot doesn't kick the user out, but a memory dump can't reveal the access token. See [auth-bootstrap.md](./auth-bootstrap.md) for the exact restore order, refresh queue, direct reload behavior, and live-update fallback.
- A guest's language follows the device (`matchLanguage`); once a person is signed in, the language saved on their account wins and is taken over from the `user-data` answer, once per person and saved language (`accountLanguageToAdopt`, `services/accountLanguage.ts`), so a language just picked in the app is not undone. The live preview pins its own language.
- `SessionSyncProvider` holds the authenticated `user-data` query, watches `acl_version`, watches the `X-Acl-Stamp` of every reply, and subscribes directly to Mercure via `hooks/useAclEventStream.ts` (guests too, foreground only). `GET /auth/events` returns `topics: [{ topic, events }]`. The app opens **one** stream and subscribes to every granted topic whose events it handles: `changed`, `impersonation-status` and `plugin` (`services/syncStream.ts`). A `changed` message reads again only the queries its tags name (`services/syncApply.ts`); the `activity` tag reads user data and the open page again. The same `changed` notice is also handed to `IHostRealtime` listeners of the event `changed` (`dispatchChangedNotice` in `services/realtimeHost.ts`), so a plugin that subscribed with `realtime.subscribe(<plugin topic path>, 'changed', …)` refreshes when stored data tagged for it changes. `impersonation-status` reads user data again. A `plugin` event is handed to `services/realtimeHost.ts`. Plugins receive `realtime` as `gatedRealtimeHost`: `subscribe(topic, event, listener)` matches a granted topic that equals the requested topic or ends with `'/' + topic` (a `pluginTopicPath` from shared 0.1.3 has no instance prefix). An ungranted topic delivers nothing. The same host object exposes `pagePrompt()`. On Expo Web this is still a direct hub connection, not a same-origin BFF proxy; the browser host therefore must be allow-listed in both Symfony API CORS and the Mercure hub `cors_origins`.
- Participant activity: the page envelope carries `activity` next to `sync` (`track`, `page_ref`). `pageService` attaches that block because `pageFromPayload` does not copy it. The tracked page is the page on screen: `CmsPageScreen` names its screen key and layer (`sheet` for a page sheet, `route` otherwise) and, on a route screen, whether it is focused. A sheet stands before the page under it; the focused route before other mounted routes. A page that finishes loading under a sheet neither ends the sheet's view nor takes its click. The push prompt (`pagePrompt()`) follows the same order. `CmsPageScreen` opens a page view when `activity.track` is true. `BasicStyle` wraps every section in `ActivityTapWrapper`; a completed web click (or a native tap within 10 px) on a section with `track_clicks: true` queues a `click`. Events queued while a batch is being sent are kept. The profile style shows "Share my activity" only when `activity.choice` is `opt_in` or `opt_out`, with the switch beside its label, and saves `PUT /auth/user/activity-preference` with `{ share }`.

## Related docs

- [setup.md](../operations/setup.md) — install + first run.
- [server-selection.md](../operations/server-selection.md) — multi-tenant strategy.
- [styling/cms-classes.md](./styling/cms-classes.md) — CMS Tailwind allow-list + remap.
- [cookbook/add-style.md](../cookbook/add-style.md) — extending the renderer.
