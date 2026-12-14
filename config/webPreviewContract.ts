/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Pure web-preview embed contract: types + parser. The only import is the
 * Live Preview bridge param NAMES from `@tpfwb/shared` (the single source of
 * truth for the bridge contract; a pure JS package the `node --test` loader
 * resolves) — no runtime/expo imports — so it stays unit-testable directly under
 * `node --test`. The runtime accessor that reads build config + `window.location`
 * lives in `config/webPreview.ts` (which re-exports everything here).
 *
 * The hosting CMS iframe passes the preview intent through the URL query string:
 *
 *   /mobile-preview/?embed=1&keyword=<kw>&device=phone|tablet
 *     &orientation=portrait|landscape&frame=0|1&preview=true
 *     &previewSession=<one-time-code>&hideDebugPanel=true&banner=0
 *     &language=<locale>&modal=auto|on|off&backendUrl=<dev-only>
 *     &previewShell=1&parentOrigin=<shell-origin>
 *
 * The last two activate the Live Preview sync bridge (`PreviewSyncBridge`):
 * `previewShell=1` turns the frame into a synced preview target and
 * `parentOrigin` is the shell origin the bridge `postMessage`s to.
 */

import { PREVIEW_PARENT_ORIGIN_PARAM, PREVIEW_SHELL_PARAM } from '@tpfwb/shared';

export type TPreviewDevice = 'phone' | 'tablet';
export type TPreviewOrientation = 'portrait' | 'landscape';

/**
 * How the previewed `keyword` is presented on boot:
 *   - `auto` (default) — present it as a MODAL over home when the page is NOT on
 *     a resolved mobile menu (`mobile_drawer` / `mobile_bottom_tabs` from
 *     `GET /navigation`), otherwise route to it normally. Off-menu pages have no
 *     drawer/tab entry, so they appear as a contextual overlay.
 *   - `on`  — always present the keyword as a modal over home (explicit override,
 *     e.g. a "preview in modal" button).
 *   - `off` — never modal; always route to the keyword full-screen.
 */
export type TPreviewModalMode = 'auto' | 'on' | 'off';

export interface IWebPreviewParams {
    /** `embed=1` — running inside the CMS iframe (hide dev chrome, slim badge). */
    embed: boolean;
    /** CMS page keyword to route to on boot, if provided. */
    keyword: string | null;
    device: TPreviewDevice;
    orientation: TPreviewOrientation;
    /** `frame=0` disables the device frame even when embedded. */
    frame: boolean;
    /** `preview=true` fetches draft/unpublished CMS content. */
    preview: boolean;
    /** One-time preview-session code to exchange for a scoped JWT. */
    previewSession: string | null;
    /** `hideDebugPanel=true` suppresses the floating debug FAB. */
    hideDebugPanel: boolean;
    /** `banner=0` hides the slim "preview" badge. */
    banner: boolean;
    /** Locale override for the preview render. */
    language: string | null;
    /** How to present the previewed keyword on boot (off-menu → modal in `auto`). */
    modal: TPreviewModalMode;
    /** Dev-only backend origin override (ignored in production preview). */
    backendUrl: string | null;
    /**
     * `previewShell=1` — the frame is embedded in the CMS Live Preview shell and
     * should run its sync bridge (report navigations up, accept navigate-to-keyword
     * commands down). Absent for a plain (non-synced) embed.
     */
    previewShell: boolean;
    /** Shell origin the sync bridge targets its `postMessage` to (never `'*'`). */
    parentOrigin: string | null;
}

/** Defaults applied when a param is absent or when not running on web. */
export const EMPTY_PREVIEW_PARAMS: IWebPreviewParams = {
    embed: false,
    keyword: null,
    device: 'phone',
    orientation: 'portrait',
    frame: true,
    preview: false,
    previewSession: null,
    hideDebugPanel: false,
    banner: true,
    language: null,
    modal: 'auto',
    backendUrl: null,
    previewShell: false,
    parentOrigin: null,
};

const TRUE_TOKENS = new Set(['1', 'true', 'yes', 'on']);
const FALSE_TOKENS = new Set(['0', 'false', 'no', 'off']);

function parseBool(value: string | null, fallback: boolean): boolean {
    if (value === null) return fallback;
    const v = value.trim().toLowerCase();
    if (TRUE_TOKENS.has(v)) return true;
    if (FALSE_TOKENS.has(v)) return false;
    return fallback;
}

function parseDevice(value: string | null): TPreviewDevice {
    return value === 'tablet' ? 'tablet' : 'phone';
}

function parseOrientation(value: string | null): TPreviewOrientation {
    return value === 'landscape' ? 'landscape' : 'portrait';
}

/** `on`/truthy → 'on'; `off`/falsy → 'off'; absent/`auto`/unknown → 'auto'. */
function parseModalMode(value: string | null): TPreviewModalMode {
    if (value === null) return 'auto';
    const v = value.trim().toLowerCase();
    if (v === 'auto') return 'auto';
    if (TRUE_TOKENS.has(v) || v === 'on') return 'on';
    if (FALSE_TOKENS.has(v) || v === 'off') return 'off';
    return 'auto';
}

function nonEmptyOrNull(value: string | null): string | null {
    if (value === null) return null;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
}

/**
 * Pure parser for the embed contract. Accepts a raw query string
 * (`"/?a=1&b=2"`, `"?a=1"`, or `"a=1&b=2"`) or a `URLSearchParams`.
 *
 * Defaults match the contract: not embedded, phone/portrait, frame on, preview
 * off, banner on, debug panel shown.
 */
export function parseWebPreviewParams(search: string | URLSearchParams): IWebPreviewParams {
    const sp = typeof search === 'string' ? new URLSearchParams(search) : search;

    return {
        embed: parseBool(sp.get('embed'), false),
        keyword: nonEmptyOrNull(sp.get('keyword')),
        device: parseDevice(sp.get('device')),
        orientation: parseOrientation(sp.get('orientation')),
        frame: parseBool(sp.get('frame'), true),
        preview: parseBool(sp.get('preview'), false),
        previewSession: nonEmptyOrNull(sp.get('previewSession')),
        hideDebugPanel: parseBool(sp.get('hideDebugPanel'), false),
        banner: parseBool(sp.get('banner'), true),
        language: nonEmptyOrNull(sp.get('language')),
        modal: parseModalMode(sp.get('modal')),
        backendUrl: nonEmptyOrNull(sp.get('backendUrl')),
        previewShell: parseBool(sp.get(PREVIEW_SHELL_PARAM), false),
        parentOrigin: nonEmptyOrNull(sp.get(PREVIEW_PARENT_ORIGIN_PARAM)),
    };
}
