/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { ENDPOINTS, HEADER_CLIENT_TYPE, type INavigationPayload } from '@tpfwb/shared';

import { getApiClient } from '@/services/apiClient';
import { buildMobileClientHeaders } from '@/services/clientHeaders';
import { currentSystemText } from '@/services/systemTexts';

interface INavigationEnvelope {
    data: INavigationPayload;
}

export async function fetchNavigation(languageId?: number): Promise<INavigationPayload> {
    const client = getApiClient();
    const params: Record<string, string> = {};
    if (languageId) {
        params.language_id = String(languageId);
    }
    const resp = await client.get<INavigationEnvelope>(ENDPOINTS.NAVIGATION.GET, {
        params: Object.keys(params).length ? params : undefined,
    });
    if (!resp.data.data) {
        throw new Error(currentSystemText('mobile.navigation_service.navigation_payload_missing'));
    }
    return resp.data.data;
}

export async function recordLastVisited(payload: {
    page_id: number;
    keyword: string;
    url?: string;
    platform?: 'web' | 'mobile';
}): Promise<void> {
    const client = getApiClient();
    await client.put(ENDPOINTS.NAVIGATION.LAST_VISITED, payload, {
        headers: {
            ...buildMobileClientHeaders(),
            [HEADER_CLIENT_TYPE]: payload.platform ?? 'mobile',
        },
    });
}
