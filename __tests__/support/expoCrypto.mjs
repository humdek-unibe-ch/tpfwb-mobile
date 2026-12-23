/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/** Stand-in for the native module `expo-crypto` under `node --test`. */
import { randomUUID as nodeRandomUUID } from 'node:crypto';

export function randomUUID() {
    return nodeRandomUUID();
}
