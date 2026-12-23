/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A tap is a click, a scroll is not (P10-A6). Native platform; the section
 * wrapper is tracked with `track_clicks: true`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createActivityTapController } from '../../components/renderer/activityTap.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

test('a tap is a click, a scroll is not', () => {
    let clicks = 0;
    const tap = createActivityTapController(() => {
        clicks += 1;
    });

    tap.start({ x: 0, y: 0 });
    tap.end({ x: 3, y: 4 });
    assert.equal(clicks, 1);

    tap.start({ x: 0, y: 0 });
    tap.end({ x: 0, y: 30 });
    assert.equal(clicks, 1);

    tap.start({ x: 0, y: 0 });
    tap.cancel();
    assert.equal(clicks, 1);
});

test('the section wrapper uses touch handlers on native and click capture on web', () => {
    const source = read('components/renderer/ActivityTapWrapper.tsx');
    assert.match(source, /onTouchStart/);
    assert.match(source, /onTouchEnd/);
    assert.match(source, /onTouchCancel/);
    assert.match(source, /onClickCapture/);
    assert.match(source, /addEventListener\('click', onClickCapture, true\)/);
    assert.match(read('components/renderer/BasicStyle.tsx'), /ActivityTapWrapper/);
    assert.match(read('components/renderer/BasicStyle.tsx'), /track_clicks/);
});
