/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Guest language matching (F617, P6-A3).
 * Run with `npx jest services/__tests__/languageService.match.test.ts`.
 * The same cases also live in `__tests__/unit/languageService.match.test.mjs` for `npm test`.
 */
import { matchLanguage } from '../matchLanguage';

declare function describe(name: string, fn: () => void): void;
declare function it(name: string, fn: () => void): void;
declare function expect(value: unknown): { toBe(expected: unknown): void; toBeNull(): void };

const LANGUAGES = [
    { id: 2, locale: 'en-GB', language: 'English (GB)' },
    { id: 1, locale: 'de-CH', language: 'Deutsch (Schweiz)', isDefault: true },
];

describe('matchLanguage', () => {
    it('matches de-CH exactly', () => {
        expect(matchLanguage('de-CH', LANGUAGES)?.locale).toBe('de-CH');
    });

    it('matches de-DE by base to de-CH', () => {
        expect(matchLanguage('de-DE', LANGUAGES)?.locale).toBe('de-CH');
    });

    it('falls back to the isDefault language for fr-FR', () => {
        expect(matchLanguage('fr-FR', LANGUAGES)?.locale).toBe('de-CH');
        expect(matchLanguage('fr-FR', LANGUAGES)?.id).toBe(1);
    });

    it('returns null for an empty list', () => {
        expect(matchLanguage('de-CH', [])).toBeNull();
    });
});
