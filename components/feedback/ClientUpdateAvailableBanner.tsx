/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Soft update hint when a reply carries `X-Client-Update: available`.
 * Texts come from `GET /client-version` (`tpfwb-mobile-config`). Dismissible for
 * the rest of the app start; no timer or polling.
 */

import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { runtimeConfig } from '@/config/runtime';
import { getClientUpdateController, updateAvailableViewModel } from '@/services/clientUpdate';

export function ClientUpdateAvailableBanner(): React.ReactElement | null {
    const controller = getClientUpdateController();
    const [, setTick] = useState(0);

    useEffect(() => controller.subscribe(() => setTick((n) => n + 1)), [controller]);

    const labels = updateAvailableViewModel(controller.getHintTexts());
    if (!labels) {
        return null;
    }

    const storeUrl = runtimeConfig.storeUrl;

    return (
        <View style={styles.banner} accessibilityRole="summary">
            <Text style={styles.title}>{labels.title}</Text>
            <Text style={styles.body}>{labels.body}</Text>
            {storeUrl ? (
                <Pressable
                    onPress={() => {
                        void Linking.openURL(storeUrl);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={labels.storeButton}
                >
                    <Text style={styles.link}>{labels.storeButton}</Text>
                </Pressable>
            ) : null}
            <Pressable
                onPress={() => controller.dismissHint()}
                accessibilityRole="button"
                accessibilityLabel={labels.dismissButton}
            >
                <Text style={styles.dismiss}>{labels.dismissButton}</Text>
            </Pressable>
        </View>
    );
}

const styles = StyleSheet.create({
    banner: {
        backgroundColor: '#EFF6FF',
        borderColor: '#3B82F6',
        borderWidth: 1,
        borderRadius: 8,
        padding: 12,
        margin: 12,
    },
    title: {
        color: '#1E3A8A',
        fontWeight: '700',
        marginBottom: 6,
    },
    body: {
        color: '#1E3A8A',
        fontSize: 13,
        marginBottom: 8,
    },
    link: {
        color: '#1D4ED8',
        fontWeight: '600',
        marginBottom: 6,
        textDecorationLine: 'underline',
        fontSize: 13,
    },
    dismiss: {
        color: '#1E3A8A',
        textDecorationLine: 'underline',
        fontSize: 12,
    },
});
