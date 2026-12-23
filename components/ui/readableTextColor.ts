/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

const LIGHT_LABEL = '#ffffff';
const DARK_LABEL = '#0b1622';
/** WCAG contrast a large or bold label needs. */
const MIN_CONTRAST = 3;

function channel(value: number): number {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function parseHex(background: string): [number, number, number] | null {
    if (/^#[0-9a-fA-F]{3}$/.test(background)) {
        const r = background.charAt(1);
        const g = background.charAt(2);
        const b = background.charAt(3);
        return [parseInt(r + r, 16), parseInt(g + g, 16), parseInt(b + b, 16)];
    }
    if (/^#[0-9a-fA-F]{6}$/.test(background)) {
        return [
            parseInt(background.slice(1, 3), 16),
            parseInt(background.slice(3, 5), 16),
            parseInt(background.slice(5, 7), 16),
        ];
    }
    return null;
}

/** White on the given background when it can be read, else a dark label. Not a hex colour: white. */
export function readableTextColor(background: string): string {
    const rgb = parseHex(background);
    if (!rgb) {
        return LIGHT_LABEL;
    }
    const luminance = 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
    const contrast = 1.05 / (luminance + 0.05);
    return contrast >= MIN_CONTRAST ? LIGHT_LABEL : DARK_LABEL;
}
