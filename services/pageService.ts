/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Thin service wrapping `/cms-api/v1/pages/by-keyword/{keyword}`,
 * `/cms-api/v1/pages/resolve` and the page list endpoint. The mobile app
 * consumes pages by keyword (not by id) for human-friendly deep links, and by
 * full URL path for parameterized deep links via the DB-driven `page_routes`
 * resolver (issue #30).
 *
 * Resolve URLs are built exclusively through shared `buildPagesResolveUrl` so
 * encoding matches frontend SSR and the browser client.
 */

import {
    ENDPOINTS,
    buildPagesResolveUrl,
    pageFromPayload,
    transformPagesData,
    type IGetPageResponse,
    type IGetPagesResponse,
    type IPageActivity,
    type IPageContent,
    type IPageItem,
    type IResolvePageResponse,
} from '@tpfwb/shared';

import { getApiClient } from '@/services/apiClient';
import { pageViewHeaders } from '@/services/pageViewPolicy';

/** Cached page plus the activity block the envelope puts next to `sync`. */
export type TPageWithActivity = IPageContent & { activity?: IPageActivity };

/**
 * A 2xx page answer without a page. A refusal never arrives as a 2xx (its code is in `error`, its text in `message`,
 * read from the thrown Axios error), so this is a code for the logs, never shown.
 */
export const PAGE_PAYLOAD_MISSING = 'page_payload_missing';

interface IFetchPageOptions {
    languageId?: number;
    preview?: boolean;
    /**
     * This fetch is the view of the opening of the page (`X-Page-View: 1`, contract C7). Only the first fetch of a
     * screen sets it: never a refetch, a prefetch or a preview.
     */
    view?: boolean;
}

export async function fetchPageByKeyword(keyword: string, options: IFetchPageOptions = {}): Promise<TPageWithActivity> {
    const client = getApiClient();
    const params: Record<string, string> = {};
    if (options.languageId) params.language_id = String(options.languageId);
    if (options.preview) params.preview = 'true';

    const resp = await client.get<IGetPageResponse>(ENDPOINTS.PAGES.BY_KEYWORD(keyword), {
        params: Object.keys(params).length ? params : undefined,
        headers: pageViewHeaders(options.view),
    });
    const page = pageFromPayload(resp.data.data);
    if (!page) throw new Error(PAGE_PAYLOAD_MISSING);
    return withPageActivity(page, resp.data.data);
}

/**
 * Resolve a full public URL path via the shared resolve contract (issue #30).
 */
export async function resolvePageByPath(path: string, options: IFetchPageOptions = {}): Promise<TPageWithActivity> {
    const client = getApiClient();
    const url = buildPagesResolveUrl({
        path,
        languageId: options.languageId,
        preview: options.preview,
    });
    const resp = await client.get<IResolvePageResponse>(url, { headers: pageViewHeaders(options.view) });
    const page = pageFromPayload(resp.data.data);
    if (!page) throw new Error(PAGE_PAYLOAD_MISSING);
    return withPageActivity(page, resp.data.data);
}

/** The envelope's `activity` sits next to `page` and `sync`; the cached page carries it. */
export function withPageActivity(
    page: IPageContent,
    payload: { activity?: IPageActivity } | null | undefined,
): TPageWithActivity {
    if (!payload?.activity) {
        return page;
    }
    return { ...page, activity: payload.activity };
}

export async function fetchPages(languageId?: number): Promise<IPageItem[]> {
    const client = getApiClient();
    const url = languageId ? ENDPOINTS.PAGES.LIST_WITH_LANGUAGE(languageId) : ENDPOINTS.PAGES.LIST;
    const resp = await client.get<IGetPagesResponse>(url);
    return transformPagesData((resp.data.data ?? []) as unknown as Parameters<typeof transformPagesData>[0]);
}
