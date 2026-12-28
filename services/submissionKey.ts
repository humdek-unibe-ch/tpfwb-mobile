/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * One id per opened form (contract C1). A repeat of a stored key by the same
 * owner in the same form returns the stored record; the fingerprint tells a
 * later try with changed values from a retry of the same send.
 */
import * as Crypto from 'expo-crypto';

import type { IPickedFile, TPickedFiles } from '@/services/formRequests';

export interface ISubmissionAttempt {
    key: string;
    fingerprint: string | null;
}

/**
 * UUID v4 in lower case. Always from `expo-crypto`: a native build has no global `crypto`, so nothing here may
 * lean on the one that browsers and Node have. The unit tests load a stand-in (`__tests__/support/loader.mjs`).
 */
export function newSubmissionKey(): string {
    return Crypto.randomUUID().toLowerCase();
}

export function startAttempt(): ISubmissionAttempt {
    return { key: newSubmissionKey(), fingerprint: null };
}

function filePart(file: IPickedFile): { name: string; size: number | null } {
    return { name: file.name, size: typeof file.size === 'number' ? file.size : null };
}

function stableValue(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map(stableValue);
    }
    if (value !== null && typeof value === 'object') {
        const source = value as Record<string, unknown>;
        const out: Record<string, unknown> = {};
        for (const name of Object.keys(source).sort()) {
            if (name === 'submission_key') {
                continue;
            }
            out[name] = stableValue(source[name]);
        }
        return out;
    }
    return value;
}

/**
 * A stable JSON of names and values. A picked file counts by name and size.
 * `submission_key` is left out so the fingerprint describes the typed form.
 */
export function submissionFingerprint(body: object, files: TPickedFiles = {}): string {
    const fileParts: Record<string, { name: string; size: number | null }> = {};
    for (const name of Object.keys(files).sort()) {
        const file = files[name];
        if (file !== undefined) {
            fileParts[name] = filePart(file);
        }
    }
    return JSON.stringify({ body: stableValue(body), files: fileParts });
}

/** The first try was stored after all, but the person has changed the values since. */
export function shouldSaveAsChange(
    attempt: ISubmissionAttempt,
    now: string,
    data: { repeated?: boolean } | undefined,
): boolean {
    return data?.repeated === true && attempt.fingerprint !== null && attempt.fingerprint !== now;
}

/** The version a create writes. The repeat's answer names the current one, which may hold another person's change (rule 2.13). */
export const CREATED_RECORD_VERSION = 1;

/** A changed retry saves over what the lost create wrote; if someone changed the record since, the server answers 409. */
export function changeOfCreated(recordId: string): { update_based_on: { record_id: string }; expected_version: number } {
    return { update_based_on: { record_id: recordId }, expected_version: CREATED_RECORD_VERSION };
}

/** Keep the key; remember the first fingerprint of an unsure send. */
export function keepAfterUnsure(attempt: ISubmissionAttempt, now: string): ISubmissionAttempt {
    return { key: attempt.key, fingerprint: attempt.fingerprint ?? now };
}
