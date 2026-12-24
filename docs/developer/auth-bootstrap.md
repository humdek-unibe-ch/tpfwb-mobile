/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
# Auth, Bootstrap, and Live Updates

Audience: Developers and technical operators.
Status: active.
Applies to: TPF Workbench mobile app (tpfwb-mobile).
Last verified: 2026-12-24 (Mercure 1.0: access tokens, `match`, hub 1.1.9, D375); 2026-12-18 (the signed-in person's id is the public id, D329); 2026-12-17 (one stream `topics`; activity queue cleared with the other caches).
Source of truth: Runtime code, configuration, and tests in this repository.

## Boot Order

Cold starts and browser reloads MUST NOT start CMS requests until the
server URL and the auth bootstrap are settled. The order is fixed:

1. **`ServerProvider`** restores the selected server. In production
   builds the URL is baked into `runtimeConfig.bakedBackendUrl`; in
   dev/preview it is read from
   `SECURE_STORE_KEYS.SERVER_URL` (`expo-secure-store` on native,
   `localStorage` on Expo Web). When this finishes
   `useServerStore.hydrated` flips to `true`.
2. **`QueryProvider`** mounts a single `QueryClient`. Persisted queries
   share a `QUERY_CACHE_BUSTER`; auth-scoped keys (`pages`, `page`,
   `user-data`) include the server URL and the auth scope (`auth` /
   `anon`) so cache entries from the wrong tenant or the wrong identity
   can never serve.
3. **`AuthProvider`** waits for `useServerStore.hydrated`. If a server
   exists, it calls `refreshAccessToken()` (the shared singleton) which:
    - reads the persisted refresh token,
    - POSTs `/cms-api/v1/auth/refresh-token`,
    - persists the rotated refresh token BEFORE setting the access
      token in memory,
    - sets the access token in the auth store.
   If the backend rejects the token (`400/401/403`) the auth session is
   cleared. Network/timeout failures keep the refresh token so the next
   launch / next 401 can recover.
4. **`AuthProvider` Phase 2** fetches `/cms-api/v1/auth/user-data` and
   stores the user in `useAuthStore`. The user-data `id` is the person's
   public id (UUID v4). This step never clears the
   tokens: the access token is freshly minted, so any 401 here will be
   handled by the apiClient interceptor on the next request.
5. **`AuthProvider`** flips `useAuthStore.bootstrapped = true`. The
   root `RootStackInner` waits for `serverHydrated && (!serverUrl ||
   bootstrapped)` before mounting the navigator, and CMS query hooks
   (`usePages`, `usePageContent`) only enable after that flag.
6. **`ServerStatusGate`** pings `/cms-api/v1/languages`. If it fails
   the user lands on an actionable error screen (Retry / Change
   server) instead of a blank or permanent loading screen.
7. **`SessionSyncProvider`** keeps `user-data` fresh, watches
   `acl_version` to invalidate `pages` / `page`, and runs the
   live-update channel (see "Live Updates" below).
8. **`ActivityProvider`** starts the activity session after session sync
   (see [architecture.md](./architecture.md)).

## Single Refresh Path

The backend rotates the refresh token on every successful call:
`processRefreshToken()` removes the old `RefreshToken` row and creates
a new one. The same string can only be exchanged once. Two refresh
calls in flight with the same token deterministically lose the
session: the loser receives `401`, `clearAuthSession()` removes the
token from storage, and the user is logged out forever.

To prevent that, **every refresh — bootstrap or interceptor 401-retry
— goes through `services/tokenRefreshService.refreshAccessToken()`**:

- Module-level `inFlight` promise. Concurrent callers join the same
  promise, the rotated token is persisted before any of them returns.
- Persists the rotated refresh token BEFORE setting the access token
  in memory. A parallel reader can never see a new access token paired
  with a stale refresh token.
- Credential rejection (`400/401/403`) clears the auth session once.
- Network / 5xx returns `null` and leaves the token in place so the
  next attempt can recover.

The same idea protects the bootstrap itself: `AuthProvider` holds a
**module-scoped** `bootstrapPromise`. React StrictMode double-invoke,
parent re-mounts, and Fast Refresh in dev all join the same call.
Without this guard a second mount would burn the rotated refresh
token and the backend would reject it.

## Auth Persistence

- The **access token** is in memory only (`useAuthStore`). Never
  persisted.
- The **refresh token** is persisted via `secureStore`:
  - Native iOS/Android — `expo-secure-store`.
  - Expo Web preview — `localStorage` fallback. SecureStore is not a
    durable browser API, so we deliberately use the simplest
    same-origin store the browser can give us. Private/incognito
    windows that block storage degrade gracefully: the user has to log
    in again per session.

On reload or restart:
- `ServerProvider` restores the server URL synchronously from storage.
- `AuthProvider` exchanges the refresh token for a fresh access token.
- If refresh succeeds the session is restored before the router
  mounts.
- If refresh fails with `400/401/403` the auth state and refresh token
  are cleared and the next protected route redirects to login.
- Network/timeout failures keep the token so the next launch can try
  again.

## Token Refresh on 401

All API requests go through `services/apiClient.ts`:

- `X-Client-Type: mobile` and `X-Client-Version` (the JS release from
  `package.json`) are attached on every request through
  `buildMobileClientHeaders()`.
- `Authorization: Bearer <accessToken>` is attached when an in-memory
  access token exists.
- A `401` response runs the request once more after
  `refreshAccessToken()`. The retried request carries `_retry = true`
  so an infinite loop is impossible.
- Several parallel 401s collapse into a single refresh because of the
  `inFlight` singleton.
- Credential rejection clears the auth session once.
- A `426 client_update_required` enters the blocking update-required
  state once (no retry). The root layout then shows
  `ClientUpdateRequiredScreen` over splash and the auth gate. Soft
  updates use the `X-Client-Update: available` reply header and one
  `GET /client-version` per app start for the dismissible banner.
  Every label on those screens (title, body, checking text, store and
  dismiss / try-again buttons) comes from the nested `texts` object of
  the 426 body or `/client-version` answer. Editors write and translate
  them on the `tpfwb-mobile-config` ("Mobile app") settings page. The app
  keeps English copies only as a per-key fallback when a text is missing
  or empty.
- Logout (`authService.logout`) and a server switch (server picker)
  call `clearClientUpdateState()` so both the blocking state and the
  soft hint are cleared for the next backend.

## Asset Requests (Images, Video, Audio)

Uploaded assets are served by `GET /cms-api/v1/assets/{uuid}`, which returns
an asset restricted to groups only to a member. Images, video and audio are
loaded by native players, not by `getApiClient()`, so they do not get the
interceptor's header or its 401 retry. `useAssetSource(src)`
(`components/renderer/useAssetSource.ts`) covers that:

- It resolves the URL and adds `Authorization: Bearer <token>` — for the
  backend asset route only, never for another host.
- A player cannot hand a 401 back for a retry. The hook therefore reads the
  token's `exp` claim (`services/accessTokenExpiry.ts`); when the token is
  expired or about to expire (60 s skew) it calls `refreshAccessToken()` first
  and withholds the source until the fresh token is in the auth store.
- A renewal that does not help (offline, or a token that still looks old) lets
  the request go out as it is, and one stale token is renewed once, never in a
  loop.
- The web preview is left alone: it holds a short-lived scoped token without a
  refresh token.
- On Expo Web, `expo-image` and `expo-audio` send the header; `expo-video`
  cannot, so a restricted video does not play in the web build or the web
  preview. `Image.prefetch` cannot send it either, so the image fallback
  pre-check is skipped there for a request that needs the header.

## Login and Menu Refresh

`services/authService.commitAuthSuccess()` runs the same recipe for
login and 2FA verify:

1. Set `accessToken` + `user` in `useAuthStore`.
2. Persist the refresh token. Reloads must survive.
3. Remove every cached `user-data`, `pages`, `page` query so the cache
   doesn't briefly serve the previous identity (or anonymous data) on
   the next render.
4. Refetch `user-data` synchronously so the navigation tree has
   `acl_version` and language before the redirect.
5. Invalidate `pages` / `page` so any mounted screen refetches with
   the new permissions.

The `usePages` / `usePageContent` hooks include the auth scope
(`'auth' | 'anon'`) in their query keys, so the cache entry from
"before login" never serves "after login" — the keys are different.

## Direct Reloads and Deep Links

Direct reloads on `/menu`, `/page`, or `/<keyword>`:

1. `ServerProvider` restores the server URL.
2. `AuthProvider` refreshes and hydrates the user.
3. The Stack mounts.
4. Expo Router resolves the URL to its file route.
5. `usePageContent` / `usePages` fire because their `enabled` gate
   waits for the same `bootstrapped` flag.

If the requested route is protected and the user is anonymous, the
screen redirects to `/login?redirect=<original-path>`. After login the
gate routes back to the original URL.

If no server is selected (dev/preview) the gate redirects to
`/(dev)/server-picker?redirect=<original-path>`.

If the selected server is unreachable, `ServerStatusGate` shows an
error screen with Retry and (in dev/preview) Change-server actions.

## Live Updates (Mercure SSE)

The backend exposes the same Mercure bootstrap endpoint to mobile that
the web frontend already uses. A guest may call it too:

```
GET /cms-api/v1/auth/events
→ { hubUrl, syncTopics, topics, token, expiresIn }
```

`topics` is the list the token grants, each with the event names it carries.
The app keeps `topics` whose `events` include `changed`, `impersonation-status`
or `plugin`. `syncTopics` remains `[sync/users/<public id>, sync/groups/<id>…, sync/roles/<id>…, sync/public]`
for a signed-in person and `[sync/public]` for a guest (a guest
gets a token for that topic; `token` is `null` only with `transport=cookie`). When an older answer
omits `topics`, the client derives them from `syncTopics`, `pluginTopics` and
`impersonationTopic`.

The mobile app subscribes **directly** to the Mercure hub — no BFF —
via `react-native-sse`, which is an XHR-backed `EventSource`
implementation that supports custom headers. That matters because
Mercure authenticates subscribers with a JWT in
`Authorization: Bearer …`, and the standard browser `EventSource`
cannot set headers. Expo Web uses the browser `EventSource` with the
hub cookie instead: `GET /auth/events?transport=cookie` sets it, HttpOnly, as
`__Secure-mercure_access_token` over HTTPS and `mercure_access_token` over
plain HTTP.

### Wire flow (`hooks/useAclEventStream.ts`)

1. When the app is open (**foreground only**: it closes in the background
   and opens again on return) and not in the CMS preview, call
   `GET /cms-api/v1/auth/events`, signed in or as a guest.
2. Open an SSE connection to the hub with one `match=` parameter per
   handled granted topic (and the `Authorization: Bearer ${token}` header when
   there is a token). The grants are stored for `realtimeHost`.
3. On `changed` (`{ v: 1, tags: [...] }`, names and ids only), merge what
   arrives within a random 0–300 ms delay and read again only what the tags
   name (`services/syncApply.ts`):
   - `page:<id>`, `page_draft:<id>`, `table:<id>`, `global_values` — the cached
     pages whose `sync.depends_on` names the tag, and the lists on them;
   - `navigation` — menus and the page list;
   - `acl` — user data, pages, navigation and lists, and a new bootstrap
     (the groups or roles of the person may have changed, so the topics do);
   - `activity` — user data and every open page;
   - `texts` — the system texts;
   - other tags are editor tags and ignored.
   A `plugin` event is parsed and passed to `dispatchRealtimeEvent`. An
   `impersonation-status` event reads user data again.
4. On error, exponential backoff (1s → 2s → … → 30s capped). Reset on
   the next successful `open`.
5. ~30 seconds before the subscriber JWT expires, reconnect with a
   fresh token so an idle reconnect doesn't drop a real event.
6. On return from the background the access queries are read again once
   (the stream heard nothing meanwhile).

### Backstops

- **Access stamp.** Every reply to a signed-in person carries `X-Acl-Stamp`,
  and user data carries `acl_stamp`. A reply with another stamp reads user
  data again once per new stamp (`services/aclStamp.ts`, fed by the API
  client). A lost push is repaired by the next request.
- **`sync.valid_until`.** A page may name the moment its result changes by
  itself; the open page is read again once, at that moment plus 0–2 s
  (`services/validUntil.ts`). It does not fire in the background or after
  the screen closed, and a read never follows another within a minute.
- **One view per opening.** `X-Page-View: 1` is sent only on the first fetch
  of a page by a screen that opens it (`countView: true` of
  `usePageContent`), never on a live refetch, never in preview.

### What the screen does with a refetch

The new page swaps in. A form the person is typing in keeps its input
(`mergeRefreshedInitialValues`); a section that vanished while its form had
unsaved input leaves a notice where it was. A page that is refused on the
refetch (401/403/404) stays with a notice until the person leaves it.

### CORS and the Expo Web preview

Mercure's Caddy module enforces CORS for browser subscribers. For the
Expo Web preview to subscribe directly, the browser origin must be on
the hub's `cors_origins` allow-list and on Symfony API CORS for the
bootstrap/API requests. The backend
`docker-compose.yml` (service `mercure`) already includes:

```
cors_origins http://localhost:3000 http://127.0.0.1:3000 \
            http://localhost:8081 http://127.0.0.1:8081 \
            https://mobile-preview.example.com
```

If you run the Expo dev server on a non-default port, add that origin
too and restart the hub container. If you deploy Expo Web to a stable
preview host, add that exact host to both `CORS_ALLOW_ORIGIN` and
Mercure `cors_origins`. Native iOS/Android builds do not send an
`Origin` header so they are never blocked by CORS.

### Safety-net polling

`SessionSyncProvider.useUserDataPollingFallback()` invalidates
`user-data` every 5 minutes regardless of SSE state. This keeps the
session eventually consistent if the Mercure subscription happens to
drop (mobile network buffering, hub outage, transient CORS error in a
not-yet-allow-listed dev preview).

## Where Tokens, Server URL, and Other State are Stored

| Key                              | Native (iOS/Android) | Expo Web preview |
|----------------------------------|----------------------|------------------|
| `tpfwb.refresh_token`               | `expo-secure-store` (Keychain on iOS, EncryptedSharedPreferences on Android) | `localStorage` |
| `tpfwb.server_url` (dev picker)     | `expo-secure-store` | `localStorage` |
| `tpfwb.language_locale`             | `expo-secure-store` | `localStorage` |
| `tpfwb.device_token` (Firebase push token) | `expo-secure-store` | `localStorage` (unused on web) |
| `tpfwb.activity.queue` (queued activity events) | `@react-native-async-storage/async-storage` | same |
| `tpfwb.dev_mode`                    | `expo-secure-store` | `localStorage` |
| Persisted React Query cache (`tpfwb.rq`) | `@react-native-async-storage/async-storage` (encrypted only on iOS by default) | not persisted (in-memory only) |
| Downloaded images (`expo-image` cache, restricted assets included) | device disk + memory cache, emptied on logout / server switch / rejected refresh | no image cache of its own |
| Files of earlier versions of a list entry, and current list-file downloads from `__links` (`tpfwb-history-files` in the app cache, `services/formListFileDownload.ts`) | device cache folder, emptied on logout / server switch / rejected refresh (a private copy must not outlive the session that was allowed to read it) | not downloaded (the share sheet is native only) |
| Access token (in-memory only)    | `useAuthStore` (Zustand)  — never persisted | same |
| Authenticated user object        | `useAuthStore` (Zustand) + `['user-data', serverUrl]` cache entry | same |
| Selected server URL (in-memory)  | `useServerStore` (Zustand), backed by `secureStore` for durability | same |

Implementation details:

- All persisted strings go through `services/secureStore.ts`. On
  native it forwards to `expo-secure-store`; on web it forwards to
  `globalThis.localStorage`. The same `SECURE_STORE_KEYS.*` keys work
  on both platforms.
- Native TanStack Query uses
  `@tanstack/query-async-storage-persister` with
  `@react-native-async-storage/async-storage` so cached page content
  survives a cold launch even before the network comes back. The
  persister is keyed by `QUERY_PERSIST_KEY = 'tpfwb.rq'` and busted by
  `QUERY_CACHE_BUSTER` whenever the schema changes.
- Expo Web preview intentionally skips persisted query-cache restore and
  keeps the cache in-memory only. Auth/session still persist through
  `secureStore` (`localStorage` on web), but browser reload stability
  takes priority over restoring page caches there.
- The access token is **never** persisted by design — only the long-
  lived refresh token is, and the access token is re-minted on every
  cold start through `refreshAccessToken()`.
- Logout, server-switch, and credential rejection all call
  `clearAuthSession({ clearQueries: true, reason: '<who>' })`. That
  clears: in-memory auth store + persisted refresh token + persisted
  query cache + AsyncStorage entry for the React Query persister + the
  `expo-image` disk and memory caches, which hold downloaded restricted
  assets + the files of earlier entry versions the person downloaded
  (`historyFiles` step) + the activity queue (`activityQueue` step,
  `tpfwb.activity.queue`). The cache steps live in `services/clientCaches.ts`; every step
  runs even when another one fails, and a failing step never stops the
  sign-out.

### Inspecting the storage at runtime

In dev/preview, the Floating Debug Panel exposes:

- **Auth tab**: `bootstrapped`, has-access-token, current user's public id.
- **Server tab**: selected URL + the dev-only web preview controls
  (`Device frame`, `Device`, `Orientation`, and `Preview content`).
- **Queries tab**: every cached key, including the persisted ones.
- **Logs tab**: the in-memory log buffer (`debugLogger`). Every API
  call also lands on the standard browser/native `console` so you can
  grep for `[sh:api]`, `[sh:tokenRefresh]`, `[sh:aclEvents]`,
  `[sh:session]`, `[sh:ServerProvider]`, and `[sh:AuthProvider]`.

On Expo Web you can open the browser DevTools Storage tab and look at
`localStorage` directly to confirm `tpfwb.refresh_token` and
`tpfwb.server_url` are present. On native, use the Expo dev menu's
"Inspect storage" or run `adb shell run-as <package> ls files/` (Android)
to inspect the SecureStore artefact.

## Files Involved

- `services/tokenRefreshService.ts` — single refresh singleton.
- `services/apiClient.ts` — axios instance with the 401 retry hook
  and per-request `[sh:api]` console logs.
- `services/authService.ts` — login / 2FA / logout helpers.
- `services/sessionService.ts` — `clearAuthSession`,
  `removeAuthScopedQueries`, `invalidateAuthScopedQueries`.
- `services/clientCaches.ts` — empties the query cache (memory +
  persisted), the image caches and the downloaded files of earlier entry
  versions together.
- `services/formListFileDownload.ts` — reads a file of an earlier entry
  version with the session, keeps it in the app cache and opens the share
  sheet; `services/formListFiles.ts` holds the pure parts (request, names,
  meaning of a refusal).
- `services/accessTokenExpiry.ts` — reads a JWT access token's `exp`.
- `components/renderer/useAssetSource.ts` — bearer header and token
  renewal for image / video / audio requests.
- `services/secureStore.ts` — cross-platform persistent KV.
- `services/debugLogger.ts` — in-memory log buffer + console mirror.
- `providers/ServerProvider.tsx` — server URL hydration.
- `providers/AuthProvider.tsx` — module-scoped bootstrap (Zustand
  selector hooks for parent-remount safety).
- `providers/SessionSyncProvider.tsx` — user-data observer, ACL
  watcher, Mercure subscription, polling fallback.
- `providers/QueryProvider.tsx` — persisted React Query (with a
  module-scope `persistOptions` reference; mutating that on every
  render would re-trigger the suspense fallback and remount the tree).
- `hooks/useAclEventStream.ts` — Mercure subscription hook.
- `app/_layout.tsx` — splash gate + `ServerStatusGate`.
- `docker-compose.yml` in the backend repo
  (`tpfwb-backend/docker-compose.yml`, service `mercure`) — Mercure hub
  CORS allow-list (Expo Web origin must be listed).
