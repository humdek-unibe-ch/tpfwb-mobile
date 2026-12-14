/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Pure query shaping for `GET /users/managed` (contract C6). Kept free of the
 * HTTP client so `node --test` can cover page-size caps without React Native.
 */

import type { IManagedUsersQuery } from '@tpfwb/shared';

const PAGE_SIZE_MAX = 50;
const PAGE_SIZE_DEFAULT = 20;

/** Query params for the managed-users list; page size is capped at 50. */
export function managedUsersQueryParams(params: IManagedUsersQuery = {}): Record<string, string | number> {
    const query: Record<string, string | number> = {};
    if (params.search !== undefined && params.search !== '') {
        query.search = params.search;
    }
    if (params.page !== undefined) {
        query.page = params.page;
    }
    const size = params.page_size ?? PAGE_SIZE_DEFAULT;
    query.page_size = Math.min(Math.max(1, size), PAGE_SIZE_MAX);
    if (params.group_ids !== undefined && params.group_ids.length > 0) {
        query.group_ids = params.group_ids.join(',');
    }
    return query;
}
