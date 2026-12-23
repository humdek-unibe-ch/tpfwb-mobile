/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * What a form write means for the screen that sent it: saved, refused with
 * field errors, refused because the record changed meanwhile (409
 * `stale_version`), refused because a one-record form already has an entry
 * (409 `record_exists`), or failed. Pure, so `node --test` covers the mapping from
 * the backend's answers (see `__tests__/unit/formList.test.mjs`).
 */
import {
    getFormInvalidData,
    getFormRecordExists,
    getFormStaleVersion,
    type IFormRecordExistsData,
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
    /** A one-record form already has a record of the owner: keep the typed values. */
    | { kind: 'exists'; record: IFormRecordExistsData; message: string }
    /** `unsure` is true when there was no answer or the server failed (5xx) or the first try is still running. */
    | { kind: 'error'; message: string; unsure: boolean };

function errorStatus(error: unknown): number | undefined {
    const status = (error as { response?: { status?: unknown } } | null | undefined)?.response?.status;
    return typeof status === 'number' ? status : undefined;
}

function errorCode(error: unknown): string | undefined {
    const code = (error as { response?: { data?: { error?: unknown } } } | null | undefined)?.response?.data?.error;
    return typeof code === 'string' && code !== '' ? code : undefined;
}

/** No answer, a 5xx, or `submission_in_progress`: the first try may still have been stored. */
export function isUnsureFailure(error: unknown): boolean {
    const status = errorStatus(error);
    if (status === undefined) {
        return true;
    }
    if (status >= 500) {
        return true;
    }
    return errorCode(error) === 'submission_in_progress';
}

/**
 * A 2xx submit or update answer: the schema's success shape. A refusal never arrives as a 2xx; should one carry a
 * code in `error`, the text shown is its `message`, never the code.
 */
export function normalizeFormResponse(resp: IFormSubmitResponse | IFormUpdateResponse): TFormResult {
    if (resp.error) return { kind: 'error', message: resp.message ?? '', unsure: false };
    return { kind: 'ok', data: resp.data };
}

/** What a failed request means for the caller: a conflict, field errors, an existing record, or the server's own message. */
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

    const exists = getFormRecordExists(error);
    if (exists !== null) {
        return { kind: 'exists', record: exists, message: apiErrorText(error, '') };
    }

    // The server's text; empty when it sent none, so the screen shows its own (`describeFormFailure`).
    return { kind: 'error', message: apiErrorText(error, ''), unsure: isUnsureFailure(error) };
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
        case 'exists':
            return result.message !== '' ? result.message : fallback;
        default:
            return result.message !== '' ? result.message : fallback;
    }
}
