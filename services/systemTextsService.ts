/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { ENDPOINTS, type ISystemTextsApiResponse, type ISystemTextsResponse } from '@tpfwb/shared';

import { getApiClient } from '@/services/apiClient';

/** Every `mobile.*` system text in the language `languageId` (none chosen: the server takes `Accept-Language`). */
export async function fetchSystemTexts(languageId: number | null): Promise<ISystemTextsResponse> {
    const client = getApiClient();
    const resp = await client.get<ISystemTextsApiResponse>(ENDPOINTS.TEXTS('mobile'), {
        params: typeof languageId === 'number' ? { language_id: languageId } : undefined,
    });
    if (!resp.data.data) {
        throw new Error('system_texts_missing');
    }
    return resp.data.data;
}
