/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Pure column-selection logic for the mobile `entry-table` style.
 *
 * `fields_map` is an ordered JSON array of `field_key` values (legacy `{field_name}` objects still select a column).
 * The headers come filled from the server in `field_labels` (`field_key => header` in the page's language: the
 * author's header of a `fields_map` item, else the field's name); a key without a header shows itself. No label is
 * picked from a locale map here.
 */

import { parseFieldsMapCatalog } from '@tpfwb/shared';

export interface IEntryTableColumn {
    key: string;
    label: string;
}

const INTERNAL_KEYS = new Set(['record_id', 'id_users', '_can_delete', '_can_edit', '_version', 'entry_date']);

export function buildEntryTableColumns(
    rawFieldsMap: string | undefined,
    sampleEntry: Record<string, unknown> | undefined,
    showTimestamp: boolean,
    fieldLabels: Record<string, string> = {},
): IEntryTableColumn[] {
    const fieldKeys = parseFieldsMapCatalog(rawFieldsMap);
    const dataKeys = Object.keys(sampleEntry ?? {}).filter((key) => !INTERNAL_KEYS.has(key));
    const header = (key: string): string => fieldLabels[key] || key;

    const mapped: IEntryTableColumn[] = fieldKeys.length > 0
        ? fieldKeys
            .map((fieldKey): IEntryTableColumn | null => {
                const key = dataKeys.includes(fieldKey)
                    ? fieldKey
                    : dataKeys.find((candidate) => fieldLabels[candidate] === fieldKey);
                return key === undefined ? null : { key, label: header(key) };
            })
            .filter((column): column is IEntryTableColumn => column !== null)
        : dataKeys.map((key) => ({ key, label: header(key) }));

    return showTimestamp ? [{ key: 'entry_date', label: 'Date' }, ...mapped] : mapped;
}
