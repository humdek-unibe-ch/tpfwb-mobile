/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Runtime configuration helpers.
 *
 * Reads `extra` from `expo-constants` (populated from `app.config.ts`) so
 * the rest of the app doesn't have to know about `Constants.expoConfig`.
 */

import Constants from 'expo-constants';
import { Platform } from 'react-native';

interface IExtra {
    instanceSlug: string;
    bakedBackendUrl: string | null;
    isDevInstance: boolean;
    /** True for the `tpfwb-mobile-preview` web image / preview mode. */
    webPreviewEnabled: boolean;
    /** Base path the preview is served under (default `/mobile-preview`). */
    webPreviewBaseUrl: string;
    /** Web frontend origin for open-on-web fallbacks (null → derive at runtime). */
    webFrontendOrigin: string | null;
    /** Shared store URL (optional; production instance builds). */
    storeUrl: string | null;
    storeUrlIos: string | null;
    storeUrlAndroid: string | null;
}

const extra = (Constants.expoConfig?.extra ?? {}) as Partial<IExtra>;

function resolveStoreUrl(): string | null {
    if (Platform.OS === 'ios' && extra.storeUrlIos) {
        return extra.storeUrlIos;
    }
    if (Platform.OS === 'android' && extra.storeUrlAndroid) {
        return extra.storeUrlAndroid;
    }
    return extra.storeUrl ?? extra.storeUrlIos ?? extra.storeUrlAndroid ?? null;
}

export const runtimeConfig = {
    instanceSlug: extra.instanceSlug ?? 'dev',
    bakedBackendUrl: extra.bakedBackendUrl ?? null,
    isDevInstance: extra.isDevInstance ?? true,
    webPreviewEnabled: extra.webPreviewEnabled ?? false,
    webPreviewBaseUrl: extra.webPreviewBaseUrl ?? '/mobile-preview',
    webFrontendOrigin: extra.webFrontendOrigin ?? null,
    storeUrl: resolveStoreUrl(),
};

export type TRuntimeConfig = typeof runtimeConfig;
