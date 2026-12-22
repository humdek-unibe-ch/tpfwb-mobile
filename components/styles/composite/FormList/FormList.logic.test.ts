/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Option labels sit beside stored codes on a list row (D339, P6-A2).
 * Run with `npx jest components/styles/composite/FormList` as the brief asks;
 * the same cases also live in `__tests__/unit/formList.test.mjs` for `npm test`.
 */
import { cellOf } from './FormList.logic';

declare function describe(name: string, fn: () => void): void;
declare function it(name: string, fn: () => void): void;
declare function expect(value: unknown): { toBe(expected: unknown): void };

const COLUMN = { field: 'c', label: 'Category', format: 'text' as const, sortable: false, searchable: false };

describe('FormList.logic cellOf', () => {
    it('cellOf draws the label when present', () => {
        expect(cellOf({ values: { c: 'notice' }, labels: { c: 'Hinweis' } }, COLUMN)).toBe('Hinweis');
    });

    it('falls back to the value', () => {
        expect(cellOf({ values: { c: 'notice' }, labels: {} }, COLUMN)).toBe('notice');
    });
});
