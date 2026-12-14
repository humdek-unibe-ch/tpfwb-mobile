/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Participants the signed-in person manages (`GET /users/managed`, contract C6).
 * Used by the on-behalf picker and by the plugin host bridge
 * (`users.searchManaged`).
 */

import {
    ENDPOINTS,
    type IManagedUsersData,
    type IManagedUsersQuery,
    type IManagedUsersResponse,
} from '@tpfwb/shared';

import { getApiClient } from '@/services/apiClient';
import { managedUsersQueryParams } from '@/services/managedUsersQuery';

export { managedUsersQueryParams } from '@/services/managedUsersQuery';

/**
 * Participants the caller may fill a form for. Permission `form.on_behalf`;
 * labels only (never an e-mail or a code of someone unmanaged).
 */
export async function searchManagedUsers(params: IManagedUsersQuery = {}): Promise<IManagedUsersData> {
    const query = managedUsersQueryParams(params);
    const response = await getApiClient().get<IManagedUsersResponse>(ENDPOINTS.USERS.MANAGED, {
        params: query,
    });
    const data = response.data?.data;
    if (!data || !Array.isArray(data.items)) {
        return {
            items: [],
            total: 0,
            page: typeof query.page === 'number' ? query.page : 1,
            page_size: query.page_size as number,
        };
    }
    return data;
}
