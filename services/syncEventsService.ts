/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Mercure bootstrap for the ACL / sync event stream.
 * Rule 1.4c: network only through services/.
 */

import { ENDPOINTS } from '@tpfwb/shared';

import { getApiClient } from '@/services/apiClient';
import { debugLogger } from '@/services/debugLogger';
import { parseBootstrap, type ISyncBootstrap } from '@/services/syncStream';

export type TMercureTransport = 'header' | 'cookie';

/** A bootstrap the server refused (401, 403, 404): nothing to retry until the sign-in state or the server changes. */
export interface IBootstrapRefused {
    refused: true;
}

const REFUSED_STATUSES: readonly number[] = [401, 403, 404];

/**
 * GET /auth/events — topics and Mercure token (header) or cookie mint (cookie).
 * Returns `null` on a transient failure, `{ refused: true }` on 401/403/404.
 */
export async function fetchSyncBootstrap(
    transport: TMercureTransport,
): Promise<ISyncBootstrap | IBootstrapRefused | null> {
    try {
        const resp = await getApiClient().get<{ data?: unknown }>(ENDPOINTS.AUTH.EVENTS, {
            params: transport === 'cookie' ? { transport: 'cookie' } : undefined,
            withCredentials: transport === 'cookie',
        });
        const bootstrap = parseBootstrap(resp.data?.data);
        if (!bootstrap) {
            debugLogger.warn('events bootstrap missing fields', 'aclEvents', { data: resp.data?.data });
        }
        return bootstrap;
    } catch (e) {
        const status = (e as { response?: { status?: number } }).response?.status;
        if (typeof status === 'number' && REFUSED_STATUSES.includes(status)) {
            debugLogger.info(`events bootstrap refused (${status})`, 'aclEvents');
            return { refused: true };
        }
        debugLogger.warn(`events bootstrap failed: ${(e as Error).message}`, 'aclEvents');
        return null;
    }
}
