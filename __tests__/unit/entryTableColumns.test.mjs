/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Unit tests for the mobile `entry-table` column selector. The author picks
 * which submitted fields render through the `fields_map` JSON — the same
 * contract the web table honours; the headers come filled from the server in
 * `field_labels` (P6-A3) — so this pure resolver must:
 *   - select exactly the mapped columns when a map is set, headed by `field_labels`,
 *   - fall back to every non-bookkeeping key when no map is set,
 *   - prepend the leading "Date" column when show_timestamp is on,
 *   - tolerate empty / malformed `fields_map` JSON without throwing,
 *   - (issue #56 v2) default headers to the `field_labels` display name and
 *     resolve a `fields_map` authored against either the immutable field_key or
 *     the current display_name.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    buildEntryTableColumns,
} from '../../components/styles/forms/entryTableColumns.ts';
import { parseFieldsMapCatalog } from '@tpfwb/shared';

const SAMPLE = { record_id: 7, id_users: 3, _can_delete: true, entry_date: '2026-06-22', name: 'Ann', mood: 'ok' };

test('the version of a row is bookkeeping for a delete, never a column', () => {
    const entry = { ...SAMPLE, _version: 4, _can_edit: true };
    // Without a map every non-bookkeeping key is a column: the version must not be one of them.
    assert.deepEqual(
        buildEntryTableColumns(undefined, entry, false).map((column) => column.key),
        ['name', 'mood'],
    );
    assert.deepEqual(buildEntryTableColumns(JSON.stringify(['mood']), entry, false), [{ key: 'mood', label: 'mood' }]);
});

test('the headers are the filled field_labels of the served page (contract P2.5), in its language', () => {
    // `GET /cms-api/v1/pages/by-keyword/…?language_id=1` (German) serves plain keys and filled headers.
    const map = '["section_4947","section_4948"]';
    const entry = { record_id: 1, id_users: 3, entry_date: '2026-12-10', section_4947: 'A', section_4948: 'B' };
    assert.deepEqual(buildEntryTableColumns(map, entry, false, { section_4947: 'Der Titel', section_4948: 'section_4948' }), [
        { key: 'section_4947', label: 'Der Titel' },
        { key: 'section_4948', label: 'section_4948' },
    ]);
    // The same page in English: the same keys, the English header.
    assert.deepEqual(buildEntryTableColumns(map, entry, false, { section_4947: 'The title' })[0], { key: 'section_4947', label: 'The title' });
});

test('a legacy fields_map object still selects its column; its stored name is not a header', () => {
    const map = JSON.stringify([{ field_name: 'mood', field_new_name: 'How are you?' }]);
    assert.deepEqual(buildEntryTableColumns(map, SAMPLE, false), [{ key: 'mood', label: 'mood' }]);
    assert.deepEqual(buildEntryTableColumns(map, SAMPLE, false, { mood: 'Stimmung' }), [{ key: 'mood', label: 'Stimmung' }]);
});

test('falls back to every non-bookkeeping key when no fields_map is set', () => {
    assert.deepEqual(buildEntryTableColumns(undefined, SAMPLE, false), [
        { key: 'name', label: 'name' },
        { key: 'mood', label: 'mood' },
    ]);
});

test('resolveEntryTableEditUrl substitutes the single-brace record_id placeholder', async () => {
    const { resolveEntryTableEditUrl } = await import('../../components/styles/forms/entryTableEditUrl.ts');
    assert.equal(resolveEntryTableEditUrl('/cms/team/{record_id}', 42), '/cms/team/42');
    assert.equal(resolveEntryTableEditUrl('/cms/team/{record_id}/edit', 7), '/cms/team/7/edit');
});

test('prepends the leading Date column when show_timestamp is enabled', () => {
    const cols = buildEntryTableColumns(undefined, SAMPLE, true);
    assert.deepEqual(cols[0], { key: 'entry_date', label: 'Date' });
    assert.deepEqual(cols.slice(1), [
        { key: 'name', label: 'name' },
        { key: 'mood', label: 'mood' },
    ]);
});

test('label falls back to the field key when no header is served', () => {
    const map = JSON.stringify([{ field_name: 'name', field_new_name: '' }]);
    assert.deepEqual(buildEntryTableColumns(map, SAMPLE, false), [{ key: 'name', label: 'name' }]);
});

test('tolerates malformed / non-array fields_map JSON', () => {
    assert.deepEqual(parseFieldsMapCatalog('not json'), []);
    assert.deepEqual(parseFieldsMapCatalog('{"a":1}'), []);
    // malformed map → fall back to data keys, not a crash.
    assert.deepEqual(buildEntryTableColumns('not json', { name: 'x' }, false), [{ key: 'name', label: 'name' }]);
});

test('empty entry list yields no columns (no crash on undefined sample)', () => {
    assert.deepEqual(buildEntryTableColumns(undefined, undefined, false), []);
    assert.deepEqual(buildEntryTableColumns(undefined, undefined, true), [{ key: 'entry_date', label: 'Date' }]);
});

// Issue #56 v2: entries are keyed by the immutable field_key; the human label
// lives in field_labels (field_key => display_name).
const FIELD_KEY_SAMPLE = { record_id: 7, id_users: 3, _can_delete: true, entry_date: '2026-06-22', section_230: 'Ann', section_231: 'ok' };
const FIELD_LABELS = { section_230: 'Name', section_231: 'How are you?' };

test('default headers use the field_labels display name, not the raw field_key', () => {
    assert.deepEqual(buildEntryTableColumns(undefined, FIELD_KEY_SAMPLE, false, FIELD_LABELS), [
        { key: 'section_230', label: 'Name' },
        { key: 'section_231', label: 'How are you?' },
    ]);
});

test('default headers fall back to the field_key when no label is mapped', () => {
    assert.deepEqual(buildEntryTableColumns(undefined, FIELD_KEY_SAMPLE, false, { section_230: 'Name' }), [
        { key: 'section_230', label: 'Name' },
        { key: 'section_231', label: 'section_231' },
    ]);
});

test('fields_map catalog resolves a mapping authored against the immutable field_key', () => {
    const map = JSON.stringify(['section_231']);
    assert.deepEqual(buildEntryTableColumns(map, FIELD_KEY_SAMPLE, false, FIELD_LABELS), [
        { key: 'section_231', label: 'How are you?' },
    ]);
});

test('fields_map resolves a mapping authored against the immutable field_key (legacy objects)', () => {
    const map = JSON.stringify([{ field_name: 'section_231', field_new_name: '' }]);
    assert.deepEqual(buildEntryTableColumns(map, FIELD_KEY_SAMPLE, false, FIELD_LABELS), [
        { key: 'section_231', label: 'How are you?' },
    ]);
});

test('fields_map resolves a mapping authored against the current display_name (rename-safe)', () => {
    const map = JSON.stringify([{ field_name: 'How are you?', field_new_name: 'Mood' }]);
    assert.deepEqual(buildEntryTableColumns(map, FIELD_KEY_SAMPLE, false, FIELD_LABELS), [
        { key: 'section_231', label: 'How are you?' },
    ]);
});

test('the entry table reads no locale map (P6-A3)', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
    for (const rel of ['components/styles/forms/EntryTable.tsx', 'components/styles/forms/entryTableColumns.ts']) {
        const src = readFileSync(join(root, rel), 'utf8');
        assert.doesNotMatch(src, /fields_map_labels|parseFieldsMapLabels|field_new_name/, rel);
    }
});

test('fields_map drops a mapping that matches no field_key or display_name', () => {
    const map = JSON.stringify([
        { field_name: 'section_230', field_new_name: 'Name' },
        { field_name: 'nonexistent', field_new_name: 'Ghost' },
    ]);
    assert.deepEqual(buildEntryTableColumns(map, FIELD_KEY_SAMPLE, false, FIELD_LABELS), [
        { key: 'section_230', label: 'Name' },
    ]);
});
