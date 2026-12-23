/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A tapped push: read `data.url` and `data.job`, open the page through the
 * existing deep-link path with `?prompt=<job>` when the job is a public id,
 * and report `POST /notifications/opened`.
 */

import { isPublicId } from '@tpfwb/shared';

export interface IPushTapData {
    url?: string;
    job?: string;
}

export interface IPushTapDeps {
    openUrl: (url: string) => Promise<void> | void;
    reportOpened: (job: string) => Promise<void>;
}

/** The address the tap opens, or null when the payload has no url. */
export function pushTapTarget(data: IPushTapData | null | undefined): string | null {
    const url = typeof data?.url === 'string' ? data.url.trim() : '';
    if (url === '') {
        return null;
    }
    const job = typeof data?.job === 'string' ? data.job.trim() : '';
    if (job === '' || !isPublicId(job)) {
        return url;
    }
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}prompt=${encodeURIComponent(job)}`;
}

export async function handlePushOpened(
    message: { data?: IPushTapData } | null | undefined,
    deps: IPushTapDeps,
): Promise<void> {
    const data = message?.data;
    const target = pushTapTarget(data);
    if (target !== null) {
        await deps.openUrl(target);
    }
    const job = typeof data?.job === 'string' ? data.job.trim() : '';
    if (job !== '' && isPublicId(job)) {
        await deps.reportOpened(job);
    }
}
