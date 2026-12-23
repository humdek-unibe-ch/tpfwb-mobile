/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Option lists of a select inside a sheet must open in a portal host that lives
 * inside that sheet (F778).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf-8');

test('edit and page sheets mount a modal portal host, and the select uses it', () => {
    const formListSheet = read('../../components/styles/composite/FormList/FormListSheet.tsx');
    const pageModalHost = read('../../components/shell/PageModalHost.tsx');
    const mobileSelect = read('../../components/ui/adapters/oss/MobileSelect.tsx');

    assert.match(formListSheet, /<ModalPortalProvider>/);
    assert.match(pageModalHost, /<ModalPortalProvider>/);
    assert.match(mobileSelect, /useModalPortalHost\(\)/);
    assert.match(mobileSelect, /hostName/);
    assert.match(mobileSelect, /Select\.Portal/);
});
