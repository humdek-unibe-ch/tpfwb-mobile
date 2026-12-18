/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * On-behalf picker (C6 / P7): managed-users query, form write payload, history
 * wording, and the plugin host bridge wiring.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ENDPOINTS } from '@tpfwb/shared';

import { managedUsersQueryParams } from '../../services/managedUsersQuery.ts';
import { buildSubmitRequest, buildUpdateRequest } from '../../services/formRequests.ts';
import {
    ACTOR_KIND_WORDS,
    describeRevision,
    formListText,
    SOURCE_WORDS,
} from '../../components/styles/composite/FormList/FormList.logic.ts';
import { systemTextOf } from '../../services/systemTexts.ts';

const FORM_LIST_TEXT = formListText(systemTextOf(null));

const here = dirname(fileURLToPath(import.meta.url));

test('managed users query caps page_size at 50 and keeps search/page/group_ids (C6)', () => {
    assert.deepEqual(managedUsersQueryParams({}), { page_size: 20 });
    assert.deepEqual(
        managedUsersQueryParams({ search: 'Ada', page: 2, page_size: 100, group_ids: [3, 9] }),
        { search: 'Ada', page: 2, page_size: 50, group_ids: '3,9' },
    );
    assert.equal(ENDPOINTS.USERS.MANAGED, '/cms-api/v1/users/managed');
});

test('submit and update send on_behalf_of on JSON and multipart (P7-A1)', () => {
    const json = buildSubmitRequest({
        section_id: 12,
        page_id: 4,
        form_data: { title: 'Hi' },
        on_behalf_of: '6c5e9f3b-2d70-4eab-9c54-3f908d7e6b52',
    });
    assert.equal(json.method, 'post');
    assert.equal(json.body.kind, 'json');
    assert.equal(json.body.data.on_behalf_of, '6c5e9f3b-2d70-4eab-9c54-3f908d7e6b52');

    const multipart = buildUpdateRequest(
        {
            section_id: 12,
            page_id: 4,
            form_data: { title: 'Hi' },
            update_based_on: { record_id: '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b19' },
            expected_version: 2,
            on_behalf_of: '6c5e9f3b-2d70-4eab-9c54-3f908d7e6b52',
        },
        { photo: { uri: 'file:///a.jpg', name: 'a.jpg', mimeType: 'image/jpeg' } },
    );
    assert.equal(multipart.body.kind, 'multipart');
    const part = multipart.body.parts.find((item) => item.name === 'on_behalf_of');
    assert.deepEqual(part, { name: 'on_behalf_of', value: '6c5e9f3b-2d70-4eab-9c54-3f908d7e6b52' });
});

test('history describes on-behalf writes and keeps door words from i18n defaults (P7-A2)', () => {
    const base = {
        operation: 'update',
        source: 'form',
        actor: { name: 'Ada', is_self: false },
        impersonated_by: null,
        restored_from_version: null,
    };
    const text = FORM_LIST_TEXT;
    assert.equal(describeRevision(base, text), 'Updated by Ada via form');
    assert.equal(
        describeRevision({ ...base, actor_kind: 'on_behalf' }, text),
        'Updated on behalf by Ada via form',
    );
    assert.equal(
        describeRevision({ ...base, actor_kind: 'on_behalf', operation: 'create' }, text),
        'Created on behalf by Ada via form',
    );
    assert.equal(text[ACTOR_KIND_WORDS.on_behalf], 'on behalf');
    assert.equal(SOURCE_WORDS.form, 'historyDoorForm');
    assert.equal(
        describeRevision({ ...base, actor_kind: 'job', actor: null, source: 'job' }, text),
        'Updated by unknown [job] via scheduled job',
    );
    assert.equal(
        describeRevision({ ...base, actor_kind: 'job' }, { ...text, historyActorJob: 'Auftrag' }),
        'Updated by Ada [Auftrag] via form',
        'the actor kind word follows the language too',
    );
    assert.equal(
        describeRevision(
            { ...base, actor_kind: 'on_behalf' },
            { ...FORM_LIST_TEXT, historyOnBehalfBy: 'stellvertretend von', historyDoorForm: 'Formular' },
        ),
        'Updated stellvertretend von Ada via Formular',
    );
});

test('FormUserInput shows the picker when allow_on_behalf and form.on_behalf hold (P7-A1)', () => {
    const source = readFileSync(join(here, '../../components/styles/forms/FormUserInput/FormUserInput.tsx'), 'utf8');
    assert.match(source, /allow_on_behalf/);
    assert.match(source, /form\.on_behalf/);
    assert.match(source, /OnBehalfPicker/);
    assert.match(source, /on_behalf_of|onBehalfOfUserId/);
});

test('plugin host bridge implements users.searchManaged (P7-A3)', () => {
    const source = readFileSync(join(here, '../../services/pluginHostServices.ts'), 'utf8');
    assert.match(source, /users:\s*\{/);
    assert.match(source, /searchManaged:\s*\(params\)\s*=>\s*searchManagedUsers/);
    assert.match(source, /from '@\/services\/managedUsersService'/);
});
