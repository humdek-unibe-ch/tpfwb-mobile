/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Brand PNGs rendered from `@tpfwb/shared/brand/icon.svg` (D297).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { OUTPUTS, sourceHash } from '../../scripts/brand-sync.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const brandDir = join(root, 'assets', 'brand');

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readPngSize(filePath) {
    const buf = readFileSync(filePath);
    assert.ok(buf.subarray(0, 8).equals(PNG_SIGNATURE), `${filePath} must start with PNG signature`);
    return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
    };
}

test('each brand image exists with its size', () => {
    for (const { file, size } of OUTPUTS) {
        const path = join(brandDir, file);
        assert.equal(existsSync(path), true, `${file} must exist`);
        const { width, height } = readPngSize(path);
        assert.equal(width, size, `${file} width`);
        assert.equal(height, size, `${file} height`);
    }
});

test('source.sha256 matches @tpfwb/shared/brand/icon.svg', () => {
    const line = readFileSync(join(brandDir, 'source.sha256'), 'utf8');
    const recorded = line.trim().split(/\s+/)[0];
    assert.equal(recorded.length, 64);
    assert.equal(recorded, sourceHash());
});

test('notification icon is white on transparent', async () => {
    const file = join(brandDir, 'notification-icon.png');
    const raw = await sharp(file).ensureAlpha().raw().toBuffer();
    let opaque = 0;
    for (let i = 0; i < raw.length; i += 4) {
        const a = raw[i + 3];
        if (a > 0) {
            opaque += 1;
            assert.equal(raw[i], 255, 'r');
            assert.equal(raw[i + 1], 255, 'g');
            assert.equal(raw[i + 2], 255, 'b');
        }
    }
    assert.ok(opaque > 0, 'at least one pixel with alpha > 0');
});

test('app.config.ts names every image', () => {
    const text = readFileSync(join(root, 'app.config.ts'), 'utf8');
    for (const name of [
        './assets/brand/icon.png',
        './assets/brand/splash.png',
        './assets/brand/adaptive-icon.png',
        './assets/brand/favicon.png',
        './assets/brand/notification-icon.png',
    ]) {
        assert.ok(text.includes(name), `app.config.ts must name ${name}`);
    }
});
