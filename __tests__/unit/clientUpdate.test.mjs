/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * F1-P3 / original P3: update-required state, soft hint, server texts, clear on logout.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    CLIENT_UPDATE_AVAILABLE,
    CLIENT_UPDATE_REQUIRED_ERROR,
    HEADER_CLIENT_UPDATE,
    SYSTEM_TEXT_DEFAULTS,
} from '@tpfwb/shared';

import {
    CLIENT_UPDATE_TEXT_SYSTEM_KEYS,
    CLIENT_UPDATE_TEXTS_FALLBACK,
    createClientUpdateController,
    handleClientUpdateError,
    resolveClientUpdateTexts,
    runUpdateRequiredBootstrap,
    setClientUpdateController,
    updateAvailableViewModel,
    updateRequiredViewModel,
} from '../../services/clientUpdate.ts';

const sampleTexts = {
    update_required_title: 'Aktualisierung erforderlich',
    update_required_text: 'Bitte aktualisieren Sie die App.',
    update_required_checking: 'Suche nach Update…',
    update_required_store_button: 'Store öffnen',
    update_required_try_again_button: 'Erneut versuchen',
    update_available_title: 'Update verfügbar',
    update_available_text: 'Eine neue Version ist verfügbar.',
    update_available_store_button: 'Zum Store',
    update_available_dismiss_button: 'Für diese Sitzung ausblenden',
};

const sampleInfo = {
    minimum_version: '0.2.0',
    recommended_version: '0.3.0',
    texts: sampleTexts,
};

function axios426(info = sampleInfo) {
    return {
        response: {
            status: 426,
            data: {
                error: CLIENT_UPDATE_REQUIRED_ERROR,
                data: info,
            },
        },
    };
}

test('a 426 client_update_required enters the blocking state once (P3-A3)', () => {
    const controller = createClientUpdateController(async () => null);
    setClientUpdateController(controller);
    try {
        assert.equal(handleClientUpdateError(axios426()), true);
        assert.deepEqual(controller.getUpdateRequired(), sampleInfo);
        // Second 426 does not replace the first info / retry-loop.
        handleClientUpdateError(
            axios426({
                ...sampleInfo,
                texts: {
                    ...sampleTexts,
                    update_required_text: 'Second text',
                },
            })
        );
        assert.equal(
            controller.getUpdateRequired()?.texts.update_required_text,
            sampleTexts.update_required_text
        );
        controller.clearUpdateRequired();
        assert.equal(controller.getUpdateRequired(), null);
    } finally {
        setClientUpdateController(null);
    }
});

test('blocking screen labels come from the 426 texts (F1-P3-A1)', () => {
    const busy = updateRequiredViewModel(sampleInfo, { otaBusy: true });
    assert.equal(busy.title, sampleTexts.update_required_title);
    assert.equal(busy.body, sampleTexts.update_required_checking);
    assert.equal(busy.storeButton, sampleTexts.update_required_store_button);
    assert.equal(busy.tryAgainButton, sampleTexts.update_required_try_again_button);

    const ready = updateRequiredViewModel(sampleInfo, { otaBusy: false });
    assert.equal(ready.body, sampleTexts.update_required_text);
    assert.equal(ready.title, sampleTexts.update_required_title);
});

test('soft banner labels come from /client-version texts (F1-P3-A2)', () => {
    const labels = updateAvailableViewModel(sampleTexts);
    assert.ok(labels);
    assert.equal(labels.title, sampleTexts.update_available_title);
    assert.equal(labels.body, sampleTexts.update_available_text);
    assert.equal(labels.storeButton, sampleTexts.update_available_store_button);
    assert.equal(labels.dismissButton, sampleTexts.update_available_dismiss_button);
});

test('missing or empty text keys fall back to English per key (F1-P3-A3)', () => {
    const resolved = resolveClientUpdateTexts({
        ...sampleTexts,
        update_required_title: '',
        update_available_text: '   ',
        update_required_store_button: undefined,
    });
    assert.equal(resolved.update_required_title, CLIENT_UPDATE_TEXTS_FALLBACK.update_required_title);
    assert.equal(resolved.update_available_text, CLIENT_UPDATE_TEXTS_FALLBACK.update_available_text);
    assert.equal(
        resolved.update_required_store_button,
        CLIENT_UPDATE_TEXTS_FALLBACK.update_required_store_button
    );
    assert.equal(resolved.update_required_text, sampleTexts.update_required_text);
    assert.equal(resolved.update_available_title, sampleTexts.update_available_title);

    const fromNull = resolveClientUpdateTexts(null);
    assert.deepEqual(fromNull, CLIENT_UPDATE_TEXTS_FALLBACK);
});

test('update UI components have no hard-coded user-visible string literals (F1-P3-A4)', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
    const files = [
        'components/feedback/ClientUpdateRequiredScreen.tsx',
        'components/feedback/ClientUpdateAvailableBanner.tsx',
    ];
    for (const rel of files) {
        const src = readFileSync(join(root, rel), 'utf8');
        assert.doesNotMatch(
            src,
            /accessibilityLabel\s*=\s*['"][^'"]+['"]/,
            `${rel}: literal accessibilityLabel`
        );
        // JSX text between tags (not TypeScript `=> Promise<...>`).
        assert.doesNotMatch(
            src,
            /(?<![=])>\s*[A-Za-zÀ-ÿ][^<{]*<\//,
            `${rel}: literal JSX text node`
        );
        assert.match(src, /updateRequiredViewModel|updateAvailableViewModel|getHintTexts|labels\./);
    }
});

test('update-required OTA path: applied update reloads; otherwise store and try again (P3-A3)', async () => {
    const calls = [];
    const reloaded = await runUpdateRequiredBootstrap({
        checkForOtaUpdate: async () => {
            calls.push('ota');
            return { applied: true };
        },
        reloadApp: async () => {
            calls.push('reload');
        },
    });
    assert.deepEqual(reloaded, { kind: 'reloaded' });
    assert.deepEqual(calls, ['ota', 'reload']);

    const calls2 = [];
    const blocked = await runUpdateRequiredBootstrap({
        checkForOtaUpdate: async () => {
            calls2.push('ota');
            return { applied: false };
        },
        reloadApp: async () => {
            calls2.push('reload');
        },
        storeUrl: 'https://example.com/store',
        openUrl: async (url) => {
            calls2.push(`open:${url}`);
        },
    });
    assert.deepEqual(blocked, { kind: 'blocked', error: undefined, storeOpened: true });
    assert.deepEqual(calls2, ['ota', 'open:https://example.com/store']);

    const noStore = await runUpdateRequiredBootstrap({
        checkForOtaUpdate: async () => ({ applied: false }),
        reloadApp: async () => {},
        storeUrl: null,
    });
    assert.deepEqual(noStore, { kind: 'blocked', error: undefined, storeOpened: false });

    const controller = createClientUpdateController(async () => null);
    controller.enterUpdateRequired(sampleInfo);
    controller.clearUpdateRequired();
    assert.equal(controller.getUpdateRequired(), null);

    assert.equal(
        CLIENT_UPDATE_TEXTS_FALLBACK.update_required_text,
        'Please update the app to continue.'
    );
});

test('X-Client-Update: available fetches /client-version once and dismiss hides the hint (P3-A4)', async () => {
    let fetches = 0;
    const controller = createClientUpdateController(async () => {
        fetches += 1;
        return sampleInfo;
    });

    controller.observeClientUpdateHeaders(
        { [HEADER_CLIENT_UPDATE.toLowerCase()]: CLIENT_UPDATE_AVAILABLE },
        'http://localhost:8000'
    );
    controller.observeClientUpdateHeaders(
        { get: (name) => (name === HEADER_CLIENT_UPDATE ? CLIENT_UPDATE_AVAILABLE : undefined) },
        'http://localhost:8000'
    );
    // Allow the async fetch to settle.
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));

    assert.equal(fetches, 1);
    assert.equal(controller.getHintFetchCount(), 1);
    assert.deepEqual(controller.getHintTexts(), sampleTexts);

    controller.dismissHint();
    assert.equal(controller.getHintTexts(), null);
    assert.equal(controller.isHintDismissed(), true);

    // Further headers do not fetch again this app start.
    controller.observeClientUpdateHeaders(
        { [HEADER_CLIENT_UPDATE.toLowerCase()]: CLIENT_UPDATE_AVAILABLE },
        'http://localhost:8000'
    );
    assert.equal(controller.getHintFetchCount(), 1);
});

test('a reply without X-Client-Update shows no hint (P3-A4)', async () => {
    let fetches = 0;
    const controller = createClientUpdateController(async () => {
        fetches += 1;
        return sampleInfo;
    });
    controller.observeClientUpdateHeaders({}, 'http://localhost:8000');
    controller.observeClientUpdateHeaders(
        { [HEADER_CLIENT_UPDATE.toLowerCase()]: 'other' },
        'http://localhost:8000'
    );
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(fetches, 0);
    assert.equal(controller.getHintTexts(), null);
});

test('server switch and logout clear update-required and hint (P3-A5)', async () => {
    const controller = createClientUpdateController(async () => sampleInfo);
    setClientUpdateController(controller);
    try {
        handleClientUpdateError(axios426());
        controller.observeClientUpdateHeaders(
            { [HEADER_CLIENT_UPDATE.toLowerCase()]: CLIENT_UPDATE_AVAILABLE },
            'http://localhost:8000'
        );
        await new Promise((r) => setTimeout(r, 0));
        await new Promise((r) => setTimeout(r, 0));
        assert.ok(controller.getUpdateRequired());
        assert.ok(controller.getHintTexts());

        controller.clearAll();
        assert.equal(controller.getUpdateRequired(), null);
        assert.equal(controller.getHintTexts(), null);
        assert.equal(controller.getHintFetchCount(), 0);
        assert.equal(controller.isHintDismissed(), false);
    } finally {
        setClientUpdateController(null);
    }
});

test('logout and server-picker source call clearClientUpdateState (P3-A5)', async () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
    const auth = readFileSync(join(root, 'services/authService.ts'), 'utf8');
    const picker = readFileSync(join(root, 'app/(dev)/server-picker.tsx'), 'utf8');
    assert.match(auth, /clearClientUpdateState\s*\(/);
    assert.match(picker, /clearClientUpdateState\s*\(/);
});

/** The 426 the 0.3.0 backend sends a German visitor (`MobileClientVersionListener`, texts from `mobile.update_*`). */
function localized426() {
    return axios426({
        minimum_version: '0.3.0',
        recommended_version: '0.3.0',
        texts: { ...sampleTexts, update_required_title: 'Update nötig' },
    });
}

test('0.2.0 reader reads the localized 426 (P6-A2)', async () => {
    const old = await import('../fixtures/clientUpdate-0.2.0.ts');
    const controller = old.createClientUpdateController(async () => null);
    old.setClientUpdateController(controller);
    try {
        assert.equal(old.handleClientUpdateError(localized426()), true);
        const info = controller.getUpdateRequired();
        assert.equal(info?.texts.update_required_title, 'Update nötig');
        assert.equal(old.updateRequiredViewModel(info, { otaBusy: false }).title, 'Update nötig');
    } finally {
        old.setClientUpdateController(null);
    }
});

test('the update texts fall back to the generated English of mobile.update_*; the server text wins (P6-A2)', () => {
    assert.equal(CLIENT_UPDATE_TEXTS_FALLBACK.update_required_title, SYSTEM_TEXT_DEFAULTS['mobile.update_required.title']);
    assert.equal(CLIENT_UPDATE_TEXTS_FALLBACK.update_required_title, 'Update required');
    assert.equal(
        CLIENT_UPDATE_TEXTS_FALLBACK.update_available_dismiss_button,
        SYSTEM_TEXT_DEFAULTS['mobile.update_available.dismiss_button'],
    );
    for (const [wire, key] of Object.entries(CLIENT_UPDATE_TEXT_SYSTEM_KEYS)) {
        assert.equal(CLIENT_UPDATE_TEXTS_FALLBACK[wire], SYSTEM_TEXT_DEFAULTS[key], wire);
    }
    const controller = createClientUpdateController(async () => null);
    setClientUpdateController(controller);
    try {
        handleClientUpdateError(localized426());
        assert.equal(updateRequiredViewModel(controller.getUpdateRequired(), { otaBusy: false }).title, 'Update nötig');
    } finally {
        setClientUpdateController(null);
    }
});
