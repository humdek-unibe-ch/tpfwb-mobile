/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * P6-A1 (F490): the built-in labels of these components are system texts (`config/texts/mobile.yaml`, read through
 * `useSystemText`), so none of their shipped English may stay in the source as a literal.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SYSTEM_TEXT_DEFAULTS } from '@tpfwb/shared';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

/** Each file and the catalogue prefixes whose English it used to carry. */
const FILES = {
    'components/styles/composite/FormList/FormList.logic.ts': ['mobile.form_list.'],
    'components/styles/composite/FormList/FormList.hooks.ts': ['mobile.form_list.'],
    'services/formListFiles.ts': ['mobile.form_list.'],
    'components/styles/forms/FormUserInput/FormUserInput.tsx': ['mobile.form_user_input.'],
    'components/styles/auth/Validate.tsx': ['mobile.validate.'],
    'components/styles/auth/ResetPassword.tsx': ['mobile.reset_password.'],
    'components/feedback/ErrorScreen.tsx': ['mobile.error_screen.'],
    'components/plugin-runtime/PluginVersionMismatchBanner.tsx': ['mobile.plugin_version_mismatch_banner.'],
    'components/shell/PageList.tsx': ['mobile.page_list.'],
    'components/styles/forms/EntryTable.tsx': ['mobile.entry_table.'],
    'components/styles/auth/SystemSurfaces.tsx': ['mobile.system_surfaces.'],
    'services/clientUpdate.ts': ['mobile.update_required.', 'mobile.update_available.'],
};

/** Keys whose English is also a wire code the source compares against (`actor_kind` `'user'`), not a label. */
const CODE_WORDS = new Set(['mobile.form_list.history_actor_user']);

/** The source without block and line comments: a comment may quote a label it describes. */
function withoutComments(src) {
    return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

function escape(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The English as a string literal (any quote) or as JSX text between tags. */
function literalPattern(english) {
    const body = escape(english);
    return new RegExp(`['"\`]${body}['"\`]|>\\s*${body}\\s*<`);
}

test('every file of Step 5 has catalogue keys to check', () => {
    for (const [file, prefixes] of Object.entries(FILES)) {
        const keys = Object.keys(SYSTEM_TEXT_DEFAULTS).filter((key) => prefixes.some((prefix) => key.startsWith(prefix)));
        assert.ok(keys.length > 0, `${file}: no catalogue key under ${prefixes.join(', ')}`);
    }
});

test('no shipped English of a built-in label stays as a literal in its component', () => {
    const found = [];
    for (const [file, prefixes] of Object.entries(FILES)) {
        const src = withoutComments(readFileSync(join(ROOT, file), 'utf8'));
        for (const [key, english] of Object.entries(SYSTEM_TEXT_DEFAULTS)) {
            if (CODE_WORDS.has(key) || !prefixes.some((prefix) => key.startsWith(prefix))) continue;
            if (literalPattern(english).test(src)) found.push(`${file}: ${key} "${english}"`);
        }
    }
    assert.deepEqual(found, []);
});

test('the scan finds a label that is still a literal', () => {
    const src = withoutComments("// 'Retry' in a comment is fine\nconst label = 'Retry';\n");
    assert.equal(literalPattern('Retry').test(src), true);
    assert.equal(literalPattern('Retry').test(withoutComments("// 'Retry'\n/* \"Retry\" */\n")), false);
});
