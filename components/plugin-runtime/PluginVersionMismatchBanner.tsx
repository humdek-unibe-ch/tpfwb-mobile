/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * `PluginVersionMismatchBanner` — mobile counterpart of the web
 * banner in `tpfwb-frontend/src/app/components/cms/plugins/
 * plugin-version-mismatch-banner/PluginVersionMismatchBanner.tsx`.
 *
 * Mounts non-blocking inside the root layout (under `RootStackInner`)
 * so the user sees the warning without losing access to the app. Tap
 * to dismiss for the rest of the session; the warning re-appears on
 * the next cold launch if the drift is still present.
 *
 * Renders nothing in healthy deployments — the hook returns an empty
 * array when versions match.
 */

import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useSystemText } from '@/providers/SystemTextsProvider';
import type { TSystemText } from '@/services/systemTexts';

import { usePluginVersionWarnings, type IPluginMobileVersionWarning } from './usePluginVersionWarnings';

function describeHint(kind: IPluginMobileVersionWarning['kind'], t: TSystemText): string {
    switch (kind) {
        case 'hostNewerThanApp':
            return t('mobile.plugin_version_mismatch_banner.hint_host_newer');
        case 'appNewerThanHost':
            return t('mobile.plugin_version_mismatch_banner.hint_app_newer');
        case 'pluginNotBundled':
            return t('mobile.plugin_version_mismatch_banner.hint_not_bundled');
        default:
            return '';
    }
}

export function PluginVersionMismatchBanner(): React.ReactElement | null {
    const warnings = usePluginVersionWarnings();
    const t = useSystemText();
    const [dismissed, setDismissed] = useState(false);

    const visible = useMemo(() => warnings.length > 0 && !dismissed, [warnings, dismissed]);
    if (!visible) return null;

    return (
        <View style={styles.banner}>
            <Text style={styles.title}>
                {t(
                    warnings.length === 1
                        ? 'mobile.plugin_version_mismatch_banner.title_one'
                        : 'mobile.plugin_version_mismatch_banner.title_many',
                    { count: warnings.length },
                )}
            </Text>
            <ScrollView style={styles.scroll}>
                {warnings.map((w) => (
                    <View key={`${w.pluginId}-${w.kind}`} style={styles.row}>
                        <Text style={styles.rowTitle}>
                            {w.pluginName ?? w.pluginId}
                        </Text>
                        <Text style={styles.rowMeta}>
                            {t('mobile.plugin_version_mismatch_banner.app_v')}{w.appVersion ?? '?'} · {t('mobile.plugin_version_mismatch_banner.host_v')}{w.hostVersion}
                        </Text>
                        <Text style={styles.rowMsg}>{w.message}</Text>
                        <Text style={styles.rowHint}>{describeHint(w.kind, t)}</Text>
                    </View>
                ))}
            </ScrollView>
            <Pressable onPress={() => setDismissed(true)} accessibilityRole="button">
                <Text style={styles.dismiss}>{t('mobile.plugin_version_mismatch_banner.dismiss')}</Text>
            </Pressable>
        </View>
    );
}

const styles = StyleSheet.create({
    banner: {
        backgroundColor: '#FEF3C7',
        borderColor: '#F59E0B',
        borderWidth: 1,
        borderRadius: 8,
        padding: 12,
        margin: 12,
        maxHeight: 240,
    },
    title: {
        color: '#92400E',
        fontWeight: '700',
        marginBottom: 6,
    },
    scroll: {
        maxHeight: 160,
    },
    row: {
        paddingVertical: 6,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderColor: '#F59E0B',
    },
    rowTitle: {
        color: '#92400E',
        fontWeight: '600',
    },
    rowMeta: {
        color: '#92400E',
        fontSize: 12,
    },
    rowMsg: {
        color: '#92400E',
        fontSize: 12,
        marginTop: 2,
    },
    rowHint: {
        color: '#9A3412',
        fontSize: 12,
        fontStyle: 'italic',
        marginTop: 2,
    },
    dismiss: {
        marginTop: 8,
        color: '#92400E',
        textDecorationLine: 'underline',
        fontSize: 12,
    },
});
