/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * What a form write means for the screen that sent it: saved, refused with
 * field errors, refused because the record changed meanwhile (409
 * `stale_version`), or failed. Pure, so `node --test` covers the mapping from
 * the backend's answers (see `__tests__/unit/formList.test.mjs`).
 */
import {
    getFormInvalidData,
    getFormStaleVersion,
    type IFormStaleVersionData,
    type IFormSubmitData,
    type IFormSubmitResponse,
    type IFormUpdateResponse,
} from '@tpfwb/shared';

import { apiErrorText } from '@/services/authFailure';

type TFormUpdateData = NonNullable<IFormUpdateResponse['data']>;

export type TFormResult =
    | { kind: 'ok'; data: IFormSubmitData | TFormUpdateData | undefined }
    | { kind: 'validation'; fieldErrors: Record<string, string>; message?: string }
    /** The record changed since it was read: nothing was written. */
    | { kind: 'stale'; stale: IFormStaleVersionData }
    | { kind: 'error'; message: string };

/**
 * A 2xx submit or update answer: the schema's success shape. A refusal never arrives as a 2xx; should one carry a
 * code in `error`, the text shown is its `message`, never the code.
 */
export function normalizeFormResponse(resp: IFormSubmitResponse | IFormUpdateResponse): TFormResult {
    if (resp.error) return { kind: 'error', message: resp.message ?? '' };
    return { kind: 'ok', data: resp.data };
}

/** What a failed request means for the caller: a conflict, field errors, or the server's own message. */
export function failureOf(error: unknown): TFormResult {
    const stale = getFormStaleVersion(error);
    if (stale !== null) {
        return { kind: 'stale', stale };
    }

    // `422 invalid_form_data`: the server's `errors[]`, each naming the input (`field`) it belongs to.
    const invalid = getFormInvalidData(error);
    if (invalid !== null) {
        const fieldErrors: Record<string, string> = {};
        for (const entry of invalid.errors) {
            fieldErrors[entry.field] ??= entry.message;
        }
        return { kind: 'validation', fieldErrors };
    }

    // The server's text; empty when it sent none, so the screen shows its own (`describeFormFailure`).
    return { kind: 'error', message: apiErrorText(error, '') };
}

/**
 * What to tell the person about a write that did not succeed and has no field errors to show (an alert, a banner):
 * `staleText` when the record changed meanwhile, the server's text, else `fallback`.
 */
export function describeFormFailure(
    result: Exclude<TFormResult, { kind: 'ok' }>,
    fallback: string,
    staleText: string,
): string {
    switch (result.kind) {
        case 'stale':
            return staleText;
        case 'validation':
            return result.message ?? fallback;
        default:
            return result.message !== '' ? result.message : fallback;
    }
}
