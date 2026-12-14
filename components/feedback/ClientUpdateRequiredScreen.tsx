/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Blocking screen when the backend answers `426 client_update_required`.
 *
 * On mount it first tries an over-the-air update. If none applies, it shows
 * the server's texts (from `tpfwb-mobile-config` via the 426 body), an optional
 * store button, and try-again.
 */

import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { runtimeConfig } from '@/config/runtime';
import { useAppColors } from '@/hooks/useAppColors';
import { checkForOtaUpdate, reloadApp } from '@/native/updates';
import {
    getClientUpdateController,
    runUpdateRequiredBootstrap,
    updateRequiredViewModel,
} from '@/services/clientUpdate';

export interface IClientUpdateRequiredScreenDeps {
    checkForOtaUpdate?: typeof checkForOtaUpdate;
    reloadApp?: typeof reloadApp;
    openUrl?: (url: string) => Promise<void>;
    storeUrl?: string | null;
}

export function ClientUpdateRequiredScreen(
    deps: IClientUpdateRequiredScreenDeps = {}
): React.ReactElement {
    const colors = useAppColors();
    const controller = getClientUpdateController();
    const info = controller.getUpdateRequired();
    const storeUrl = deps.storeUrl !== undefined ? deps.storeUrl : runtimeConfig.storeUrl;
    const [otaBusy, setOtaBusy] = useState(true);
    const [otaError, setOtaError] = useState<string | null>(null);
    const startedRef = useRef(false);
    const labels = updateRequiredViewModel(info, { otaBusy });

    const runOta = deps.checkForOtaUpdate ?? checkForOtaUpdate;
    const runReload = deps.reloadApp ?? reloadApp;
    const openUrl =
        deps.openUrl ??
        (async (url: string) => {
            await Linking.openURL(url);
        });

    useEffect(() => {
        if (startedRef.current) {
            return undefined;
        }
        startedRef.current = true;
        let cancelled = false;
        void (async () => {
            // OTA only on mount; store opens from the button, not automatically.
            const result = await runUpdateRequiredBootstrap({
                checkForOtaUpdate: runOta,
                reloadApp: runReload,
                storeUrl: null,
            });
            if (cancelled) {
                return;
            }
            if (result.kind === 'reloaded') {
                return;
            }
            if (result.error) {
                setOtaError(result.error);
            }
            setOtaBusy(false);
        })();
        return () => {
            cancelled = true;
        };
    }, [runOta, runReload]);

    return (
        <View
            style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                padding: 24,
                backgroundColor: colors.background,
            }}
            accessibilityRole="summary"
        >
            <Text
                style={{
                    fontSize: 18,
                    fontWeight: '600',
                    marginBottom: 8,
                    color: colors.text,
                    textAlign: 'center',
                }}
            >
                {labels.title}
            </Text>
            <Text style={{ color: colors.textMuted, textAlign: 'center', marginBottom: 16 }}>
                {labels.body}
            </Text>
            {otaError && !otaBusy ? (
                <Text style={{ color: colors.textMuted, textAlign: 'center', marginBottom: 12 }}>
                    {otaError}
                </Text>
            ) : null}
            {!otaBusy && storeUrl ? (
                <Pressable
                    onPress={() => {
                        void openUrl(storeUrl);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={labels.storeButton}
                    style={{
                        paddingVertical: 8,
                        paddingHorizontal: 16,
                        backgroundColor: colors.primary,
                        borderRadius: 8,
                        marginBottom: 8,
                    }}
                >
                    <Text style={{ color: colors.onPrimary, fontWeight: '600' }}>
                        {labels.storeButton}
                    </Text>
                </Pressable>
            ) : null}
            {!otaBusy ? (
                <Pressable
                    onPress={() => {
                        controller.clearUpdateRequired();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={labels.tryAgainButton}
                    style={{
                        paddingVertical: 8,
                        paddingHorizontal: 16,
                        backgroundColor: colors.surfaceMuted,
                        borderRadius: 8,
                    }}
                >
                    <Text style={{ color: colors.text, fontWeight: '600' }}>
                        {labels.tryAgainButton}
                    </Text>
                </Pressable>
            ) : null}
        </View>
    );
}
