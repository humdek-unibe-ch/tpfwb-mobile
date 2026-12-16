#!/usr/bin/env node
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * brand-sync.mjs
 *
 * Renders the five native brand PNGs from `@tpfwb/shared/brand/icon.svg`
 * into `assets/brand/`. Decision D297: one master in shared; clients sync
 * with `npm run brand:sync`. Notification icon formula: section 5 decision 10.
 *
 * Usage:
 *   node scripts/brand-sync.mjs          # render PNGs + write source.sha256
 *   node scripts/brand-sync.mjs --check  # fail when hash or a PNG is missing
 *
 * Exit codes:
 *   0 — wrote / up to date
 *   1 — check failed
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

/** @type {{ file: string, size: number }[]} */
export const OUTPUTS = [
    { file: 'icon.png', size: 1024 },
    { file: 'adaptive-icon.png', size: 1024 },
    { file: 'splash.png', size: 1024 },
    { file: 'favicon.png', size: 48 },
    { file: 'notification-icon.png', size: 96 },
];

const INNER = {
    'icon.png': 824,
    'adaptive-icon.png': 640,
    'splash.png': 512,
    'favicon.png': 48,
    'notification-icon.png': 80,
};

const checkOnly = process.argv.includes('--check');
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(repoRoot, 'assets', 'brand');
const require = createRequire(import.meta.url);
const SRC = require.resolve('@tpfwb/shared/brand/icon.svg');

export function sourceHash() {
    return createHash('sha256').update(readFileSync(SRC)).digest('hex');
}

/**
 * @param {Buffer} svgBuffer
 * @param {number} size
 * @param {number} inner
 * @param {{ r: number, g: number, b: number, alpha: number }} background
 */
async function renderBase(svgBuffer, size, inner, background) {
    const padTop = Math.floor((size - inner) / 2);
    const padBottom = size - inner - padTop;
    const padLeft = Math.floor((size - inner) / 2);
    const padRight = size - inner - padLeft;
    // density 1200 (brief) rasterises this 44mm SVG to ~34646²; sharp's default
    // pixel limit refuses it unless limitInputPixels is disabled.
    return sharp(svgBuffer, { density: 1200, limitInputPixels: false })
        .resize(inner, inner, {
            fit: 'contain',
            background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .extend({
            top: padTop,
            bottom: padBottom,
            left: padLeft,
            right: padRight,
            background,
        });
}

/**
 * @param {Buffer} rgba
 * @param {number} width
 * @param {number} height
 */
function toWhiteSilhouette(rgba, width, height) {
    const out = Buffer.alloc(rgba.length);
    for (let i = 0; i < rgba.length; i += 4) {
        const r = rgba[i];
        const g = rgba[i + 1];
        const b = rgba[i + 2];
        const a = rgba[i + 3];
        const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        out[i] = 255;
        out[i + 1] = 255;
        out[i + 2] = 255;
        out[i + 3] = Math.round(a * (1 - luminance));
    }
    return sharp(out, { raw: { width, height, channels: 4 } });
}

async function writeAll() {
    mkdirSync(outDir, { recursive: true });
    const svgBuffer = readFileSync(SRC);
    const transparent = { r: 0, g: 0, b: 0, alpha: 0 };

    for (const { file, size } of OUTPUTS) {
        const inner = INNER[file];
        const target = path.join(outDir, file);
        let pipeline = await renderBase(svgBuffer, size, inner, transparent);

        if (file === 'icon.png') {
            pipeline = pipeline.flatten({ background: '#ffffff' });
        } else if (file === 'notification-icon.png') {
            const { data, info } = await pipeline
                .ensureAlpha()
                .raw()
                .toBuffer({ resolveWithObject: true });
            pipeline = toWhiteSilhouette(data, info.width, info.height);
        }

        await pipeline.png().toFile(target);
        console.log(`brand-sync: wrote assets/brand/${file}`);
    }

    const hashLine = `${sourceHash()}  @tpfwb/shared/brand/icon.svg\n`;
    writeFileSync(path.join(outDir, 'source.sha256'), hashLine, 'utf8');
}

function checkAll() {
    const hashFile = path.join(outDir, 'source.sha256');
    if (!existsSync(hashFile)) {
        console.error(
            'brand-sync: assets/brand/source.sha256 does not match @tpfwb/shared (run npm run brand:sync)',
        );
        process.exit(1);
    }
    const recorded = readFileSync(hashFile, 'utf8').trim().split(/\s+/)[0];
    if (recorded !== sourceHash()) {
        console.error(
            'brand-sync: assets/brand/source.sha256 does not match @tpfwb/shared (run npm run brand:sync)',
        );
        process.exit(1);
    }
    for (const { file } of OUTPUTS) {
        if (!existsSync(path.join(outDir, file))) {
            console.error(
                'brand-sync: assets/brand/source.sha256 does not match @tpfwb/shared (run npm run brand:sync)',
            );
            process.exit(1);
        }
    }
    console.log('brand-sync: up to date');
    process.exit(0);
}

const isMain =
    process.argv[1] != null &&
    path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isMain) {
    if (checkOnly) {
        checkAll();
    } else {
        writeAll()
            .then(() => {
                process.exit(0);
            })
            .catch((err) => {
                console.error(err);
                process.exit(1);
            });
    }
}
