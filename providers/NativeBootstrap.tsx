/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Wires up native side-effects after the app providers are ready:
 *   - Deep link initial URL + listener
 *   - Push registration once the user is authenticated
 *   - OTA update check on first run
 *
 * Render this once near the root, after AuthProvider.
 */

import { useEffect } from 'react';
import { Platform } from 'react-native';

import { adapters } from '@/components/ui/adapters';
import { useAuthStore } from '@/stores/authStore';
import { consumeInitialLink, openDeepLink, subscribeToLinks } from '@/native/deepLinks';
import {
    readInitialPush,
    registerForPushNotifications,
    subscribeNotificationOpened,
    subscribeTokenRefresh,
} from '@/native/notifications';
import { handlePushOpened } from '@/native/pushTap';
import { checkForOtaUpdate } from '@/native/updates';
import { SECURE_STORE_KEYS } from '@/constants/secureStore';
import { registerDevice, reportNotificationOpened } from '@/services/devicesService';
import { registerMobileHostServices } from '@/services/pluginHostServices';
import { secureStore } from '@/services/secureStore';
import { shouldRunNativeStartupSideEffects } from './nativeBootstrapPolicy';

async function persistAndRegister(token: string, platform: 'ios' | 'android'): Promise<void> {
    await secureStore.set(SECURE_STORE_KEYS.DEVICE_TOKEN, token);
    await registerDevice(token, platform);
}

async function openPushMessage(message: { data?: Record<string, string> } | null): Promise<void> {
    if (!message) {
        return;
    }
    await handlePushOpened(message, {
        openUrl: (url) => openDeepLink(url),
        reportOpened: (job) => reportNotificationOpened(job),
    });
}

export function NativeBootstrap(): null {
    useEffect(() => {
        // Expose authenticated host services to plugin mobile packages (e.g. the
        // SurveyJS WebView renderer) before any plugin style renders. Runs on
        // web too — the preview embeds the app and plugins use the same bridge.
        // UI adapters are handed in here (providers may import components/);
        // services/pluginHostServices never imports from components/.
        registerMobileHostServices({ ui: adapters });
        if (!shouldRunNativeStartupSideEffects(Platform.OS)) return undefined;

        void consumeInitialLink();
        const unsub = subscribeToLinks();
        void checkForOtaUpdate();
        return unsub;
    }, []);

    const accessToken = useAuthStore((s) => s.accessToken);

    useEffect(() => {
        // Push notifications are a native-only concern. On web (the CMS live
        // preview runs the app in an iframe) Firebase is unavailable, so skip
        // the whole block there.
        if (Platform.OS === 'web') return undefined;
        if (!accessToken) return undefined;
        let cancelled = false;

        void (async () => {
            const result = await registerForPushNotifications();
            if (cancelled || !result) return;
            await persistAndRegister(result.token, result.platform);
        })();

        const unsubRefresh = subscribeTokenRefresh((token) => {
            if (cancelled || !token) return;
            const platform = Platform.OS === 'ios' ? 'ios' : 'android';
            void persistAndRegister(token, platform);
        });

        const unsubTap = subscribeNotificationOpened((message) => {
            void openPushMessage(message);
        });

        void readInitialPush().then((message) => {
            if (cancelled || !message) return;
            void openPushMessage(message);
        });

        return () => {
            cancelled = true;
            unsubRefresh();
            unsubTap();
        };
    }, [accessToken]);

    return null;
}
