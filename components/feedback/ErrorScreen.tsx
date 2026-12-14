/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { Pressable, Text, View } from 'react-native';

import { useAppColors } from '@/hooks/useAppColors';
import { useSystemText } from '@/providers/SystemTextsProvider';

interface IErrorScreenProps {
    title?: string;
    message?: string;
    onRetry?: () => void;
    actionLabel?: string;
    onAction?: () => void;
}

export function ErrorScreen({
    title,
    message,
    onRetry,
    actionLabel,
    onAction,
}: IErrorScreenProps): React.ReactElement {
    // Theme-aware so the not-found / no-access / error surfaces read correctly in
    // dark mode (a black-on-dark title + grey button used to look broken).
    const colors = useAppColors();
    const t = useSystemText();
    return (
        <View
            style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                padding: 24,
                backgroundColor: colors.background,
            }}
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
                {title ?? t('mobile.error_screen.title')}
            </Text>
            {message ? (
                <Text style={{ color: colors.textMuted, textAlign: 'center', marginBottom: 16 }}>
                    {message}
                </Text>
            ) : null}
            {onRetry ? (
                <Pressable
                    onPress={onRetry}
                    style={{
                        paddingVertical: 8,
                        paddingHorizontal: 16,
                        backgroundColor: colors.primary,
                        borderRadius: 8,
                        marginBottom: 8,
                    }}
                >
                    <Text style={{ color: colors.onPrimary, fontWeight: '600' }}>{t('mobile.error_screen.retry')}</Text>
                </Pressable>
            ) : null}
            {onAction ? (
                <Pressable
                    onPress={onAction}
                    style={{
                        paddingVertical: 8,
                        paddingHorizontal: 16,
                        backgroundColor: colors.surfaceMuted,
                        borderRadius: 8,
                    }}
                >
                    <Text style={{ color: colors.text, fontWeight: '600' }}>
                        {actionLabel ?? t('mobile.error_screen.continue')}
                    </Text>
                </Pressable>
            ) : null}
        </View>
    );
}
