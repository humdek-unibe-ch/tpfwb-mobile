/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { useEffect, useState } from 'react';
import type { IWebVttCue } from '@tpfwb/shared';

import { useAssetSource } from '@/components/renderer/useAssetSource';
import { fetchCaptions } from '@/services/captions';

/**
 * Cues of the captions file named by `reference`. Empty when there is no file, the source is still
 * waiting for a fresh token, or the download failed.
 */
export function useCaptions(reference: string | undefined): readonly IWebVttCue[] {
    const source = useAssetSource(reference);
    const [loaded, setLoaded] = useState<{ uri: string; cues: readonly IWebVttCue[] } | null>(null);
    const uri = source?.uri;
    const authorization = source?.headers?.Authorization;

    useEffect(() => {
        if (!uri) {
            return undefined;
        }
        let active = true;
        const headers: Record<string, string> = authorization ? { Authorization: authorization } : {};
        void fetchCaptions(uri, headers).then((cues) => {
            if (active) setLoaded({ uri, cues });
        });
        return () => {
            active = false;
        };
    }, [uri, authorization]);

    if (!uri) return [];
    return loaded?.uri === uri ? loaded.cues : [];
}
