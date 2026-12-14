/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Keys used with `expo-secure-store`. Centralised so we don't rely on
 * stringly-typed access scattered across the app.
 */

export const SECURE_STORE_KEYS = {
    AUTH_SESSION: 'tpfwb.auth_session',
    REFRESH_TOKEN: 'tpfwb.refresh_token',
    SERVER_URL: 'tpfwb.server_url',
    LANGUAGE_LOCALE: 'tpfwb.language_locale',
    DEVICE_TOKEN: 'tpfwb.device_token',
    DEV_MODE: 'tpfwb.dev_mode',
    THEME_MODE: 'tpfwb.theme_mode',
} as const;

export type TSecureStoreKey = (typeof SECURE_STORE_KEYS)[keyof typeof SECURE_STORE_KEYS];
