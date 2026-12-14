/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Mobile client update state (F424).
 *
 * - A 426 `client_update_required` puts the app into a blocking "update
 *   required" state once (no retry loops).
 * - A reply with `X-Client-Update: available` triggers one `GET /client-version`
 *   per app start for the soft-hint texts (rule 6.3: no polling).
 * - Logout and a server switch clear both states.
 * - Screen labels come from the payload `texts` (the server's `mobile.update_*`
 *   system texts in the person's language, under their old wire names); the
 *   generated English of those keys is only the per-key fallback.
 */

import {
    CLIENT_UPDATE_AVAILABLE,
    ENDPOINTS,
    HEADER_CLIENT_UPDATE,
    getClientUpdateRequired,
    resolveSystemText,
    type IClientUpdateTexts,
    type IClientVersionInfo,
    type TMobileSystemTextKey,
} from '@tpfwb/shared';

import { buildMobileClientHeaders } from '@/services/clientHeaders';

const CLIENT_UPDATE_TEXT_KEYS = [
    'update_required_title',
    'update_required_text',
    'update_required_checking',
    'update_required_store_button',
    'update_required_try_again_button',
    'update_available_title',
    'update_available_text',
    'update_available_store_button',
    'update_available_dismiss_button',
] as const satisfies readonly (keyof IClientUpdateTexts)[];

/** The system text (`config/texts/mobile.yaml`) behind each wire name of the update answer. */
export const CLIENT_UPDATE_TEXT_SYSTEM_KEYS = {
    update_required_title: 'mobile.update_required.title',
    update_required_text: 'mobile.update_required.text',
    update_required_checking: 'mobile.update_required.checking',
    update_required_store_button: 'mobile.update_required.store_button',
    update_required_try_again_button: 'mobile.update_required.try_again_button',
    update_available_title: 'mobile.update_available.title',
    update_available_text: 'mobile.update_available.text',
    update_available_store_button: 'mobile.update_available.store_button',
    update_available_dismiss_button: 'mobile.update_available.dismiss_button',
} as const satisfies Record<keyof IClientUpdateTexts, TMobileSystemTextKey>;

/** The generated English of each system text, used when a server text is missing or empty (per key). */
export const CLIENT_UPDATE_TEXTS_FALLBACK: IClientUpdateTexts = Object.fromEntries(
    CLIENT_UPDATE_TEXT_KEYS.map((key) => [key, resolveSystemText(null, CLIENT_UPDATE_TEXT_SYSTEM_KEYS[key])]),
) as unknown as IClientUpdateTexts;

/**
 * Merge server texts with English fallbacks. Each key uses the server value
 * when it is a non-empty string; otherwise the English default.
 */
export function resolveClientUpdateTexts(
    partial: Partial<IClientUpdateTexts> | null | undefined
): IClientUpdateTexts {
    const resolved: IClientUpdateTexts = { ...CLIENT_UPDATE_TEXTS_FALLBACK };
    if (!partial) {
        return resolved;
    }
    for (const key of CLIENT_UPDATE_TEXT_KEYS) {
        const value = partial[key];
        if (typeof value === 'string' && value.trim() !== '') {
            resolved[key] = value;
        }
    }
    return resolved;
}

/** Labels for the blocking update-required screen. */
export function updateRequiredViewModel(
    info: IClientVersionInfo | null | undefined,
    options: { otaBusy: boolean }
): {
    title: string;
    body: string;
    storeButton: string;
    tryAgainButton: string;
} {
    const texts = resolveClientUpdateTexts(info?.texts);
    return {
        title: texts.update_required_title,
        body: options.otaBusy ? texts.update_required_checking : texts.update_required_text,
        storeButton: texts.update_required_store_button,
        tryAgainButton: texts.update_required_try_again_button,
    };
}

/** Labels for the soft-update banner (null when there is nothing to show). */
export function updateAvailableViewModel(
    texts: IClientUpdateTexts | Partial<IClientUpdateTexts> | null | undefined
): {
    title: string;
    body: string;
    storeButton: string;
    dismissButton: string;
} | null {
    if (!texts) {
        return null;
    }
    const resolved = resolveClientUpdateTexts(texts);
    return {
        title: resolved.update_available_title,
        body: resolved.update_available_text,
        storeButton: resolved.update_available_store_button,
        dismissButton: resolved.update_available_dismiss_button,
    };
}

export type TClientUpdateListener = () => void;

export interface IClientUpdateHintFetcher {
    (baseURL: string): Promise<IClientVersionInfo | null>;
}

export interface IClientUpdateController {
    /** Subscribe to state changes. Returns an unsubscribe function. */
    subscribe: (listener: TClientUpdateListener) => () => void;
    getUpdateRequired: () => IClientVersionInfo | null;
    /** Enter the blocking state once from a 426 (or a manual fallback). */
    enterUpdateRequired: (info: IClientVersionInfo) => void;
    /** Leave the blocking state (Try again). */
    clearUpdateRequired: () => void;
    /** Soft-hint texts from `GET /client-version`, or null when none / dismissed. */
    getHintTexts: () => IClientUpdateTexts | null;
    isHintDismissed: () => boolean;
    dismissHint: () => void;
    /**
     * Observe reply headers. When `X-Client-Update: available` appears, fetch
     * the hint texts once per app start.
     */
    observeClientUpdateHeaders: (headers: unknown, baseURL: string | null | undefined) => void;
    /** Forget both states (logout, server switch). */
    clearAll: () => void;
    /** Test helper: how many times the hint endpoint was requested. */
    getHintFetchCount: () => number;
}

function readHeader(headers: unknown, name: string): string | null {
    if (typeof headers !== 'object' || headers === null) {
        return null;
    }
    const getter = (headers as { get?: unknown }).get;
    let value: unknown;
    if (typeof getter === 'function') {
        value = (getter as (headerName: string) => unknown).call(headers, name);
    }
    if (value === undefined || value === null) {
        value = (headers as Record<string, unknown>)[name.toLowerCase()];
    }
    return typeof value === 'string' && value !== '' ? value : null;
}

export function createClientUpdateController(
    fetchHint: IClientUpdateHintFetcher
): IClientUpdateController {
    let updateRequired: IClientVersionInfo | null = null;
    let hintTexts: IClientUpdateTexts | null = null;
    let hintDismissed = false;
    let hintFetchStarted = false;
    let hintFetchCount = 0;
    const listeners = new Set<TClientUpdateListener>();

    const notify = (): void => {
        for (const listener of listeners) {
            listener();
        }
    };

    return {
        subscribe: (listener) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        getUpdateRequired: () => updateRequired,
        enterUpdateRequired: (info) => {
            if (updateRequired !== null) {
                return;
            }
            updateRequired = {
                minimum_version: info.minimum_version,
                recommended_version: info.recommended_version,
                texts: resolveClientUpdateTexts(info.texts),
            };
            notify();
        },
        clearUpdateRequired: () => {
            if (updateRequired === null) {
                return;
            }
            updateRequired = null;
            notify();
        },
        getHintTexts: () => (hintDismissed ? null : hintTexts),
        isHintDismissed: () => hintDismissed,
        dismissHint: () => {
            if (hintDismissed) {
                return;
            }
            hintDismissed = true;
            notify();
        },
        observeClientUpdateHeaders: (headers, baseURL) => {
            const value = readHeader(headers, HEADER_CLIENT_UPDATE);
            if (value?.toLowerCase() !== CLIENT_UPDATE_AVAILABLE) {
                return;
            }
            if (hintFetchStarted || !baseURL) {
                return;
            }
            hintFetchStarted = true;
            hintFetchCount += 1;
            void fetchHint(baseURL).then((info) => {
                if (!info?.texts) {
                    return;
                }
                hintTexts = resolveClientUpdateTexts(info.texts);
                notify();
            });
        },
        clearAll: () => {
            updateRequired = null;
            hintTexts = null;
            hintDismissed = false;
            hintFetchStarted = false;
            hintFetchCount = 0;
            notify();
        },
        getHintFetchCount: () => hintFetchCount,
    };
}

interface IClientVersionEnvelope {
    data?: unknown;
}

function readPartialTexts(value: unknown): Partial<IClientUpdateTexts> | null {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }
    const record = value as Record<string, unknown>;
    const partial: Partial<IClientUpdateTexts> = {};
    let sawAny = false;
    for (const key of CLIENT_UPDATE_TEXT_KEYS) {
        const entry = record[key];
        if (typeof entry === 'string') {
            partial[key] = entry;
            sawAny = true;
        }
    }
    return sawAny ? partial : null;
}

function readClientVersionInfo(value: unknown): IClientVersionInfo | null {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }
    const record = value as Record<string, unknown>;
    if (typeof record.minimum_version !== 'string' || typeof record.recommended_version !== 'string') {
        return null;
    }
    const partialTexts = readPartialTexts(record.texts);
    if (!partialTexts) {
        return null;
    }
    return {
        minimum_version: record.minimum_version,
        recommended_version: record.recommended_version,
        texts: resolveClientUpdateTexts(partialTexts),
    };
}

/** Default fetcher: one GET /client-version through raw axios (no interceptor loop). */
export async function fetchClientVersionInfo(baseURL: string): Promise<IClientVersionInfo | null> {
    const axios = (await import('axios')).default;
    try {
        const response = await axios.get<IClientVersionEnvelope>(
            `${baseURL.replace(/\/+$/, '')}${ENDPOINTS.CLIENT_VERSION}`,
            {
                headers: {
                    Accept: 'application/json',
                    ...buildMobileClientHeaders(),
                },
                timeout: 10_000,
            }
        );
        return readClientVersionInfo(response.data?.data);
    } catch {
        return null;
    }
}

const defaultController = createClientUpdateController(fetchClientVersionInfo);

let activeController: IClientUpdateController = defaultController;

/** The process-wide controller the API client and UI use. */
export function getClientUpdateController(): IClientUpdateController {
    return activeController;
}

/** Test helper: swap the controller (pass `null` to restore the default). */
export function setClientUpdateController(controller: IClientUpdateController | null): void {
    activeController = controller ?? defaultController;
}

/**
 * Handle a failed API response. Returns true when the error was a 426 that
 * entered the blocking state (callers should not retry).
 */
export function handleClientUpdateError(error: unknown): boolean {
    const info = getClientUpdateRequired(error);
    if (!info) {
        return false;
    }
    getClientUpdateController().enterUpdateRequired(info);
    return true;
}

export function observeClientUpdateHeaders(headers: unknown, baseURL?: string | null): void {
    getClientUpdateController().observeClientUpdateHeaders(headers, baseURL);
}

export function clearClientUpdateState(): void {
    getClientUpdateController().clearAll();
}

export interface IUpdateRequiredBootstrapDeps {
    checkForOtaUpdate: () => Promise<{ applied: boolean; error?: string }>;
    reloadApp: () => Promise<void>;
    openUrl?: (url: string) => Promise<void>;
    storeUrl?: string | null;
}

/**
 * Blocking-screen bootstrap: try OTA first; if none applies, optionally open
 * the store. "Try again" is `clearUpdateRequired` on the controller.
 */
export async function runUpdateRequiredBootstrap(
    deps: IUpdateRequiredBootstrapDeps
): Promise<{ kind: 'reloaded' } | { kind: 'blocked'; error?: string; storeOpened: boolean }> {
    const result = await deps.checkForOtaUpdate();
    if (result.applied) {
        await deps.reloadApp();
        return { kind: 'reloaded' };
    }
    let storeOpened = false;
    if (deps.storeUrl && deps.openUrl) {
        await deps.openUrl(deps.storeUrl);
        storeOpened = true;
    }
    return { kind: 'blocked', error: result.error, storeOpened };
}
