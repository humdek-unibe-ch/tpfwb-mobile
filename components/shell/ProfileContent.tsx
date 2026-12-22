/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Profile body shared by the `profile` drawer screen and the in-app
 * `ProfileModal`. Renders the CMS `profile` page when available, otherwise
 * a minimal themed account view with the current user info.
 */

import { useEffect } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { LoadingScreen } from '@/components/feedback/LoadingScreen';
import { PageRenderer } from '@/components/renderer/PageRenderer';
import { usePageContent } from '@/hooks/usePageContent';
import { useAuthStore } from '@/stores/authStore';
import { useAppColors } from '@/hooks/useAppColors';
import { CommunicationPreferences } from '@/components/styles/auth/CommunicationPreferences';
import { profileSheetTitle } from '@/components/shell/profileSheetTitle';
import { useSystemText } from '@/providers/SystemTextsProvider';

export function ProfileContent({ onTitle }: { onTitle?: (title: string | null) => void }): React.ReactElement {
    const t = useSystemText();
    const user = useAuthStore((s) => s.user);
    const colors = useAppColors();
    const { data, isLoading, error } = usePageContent('profile', null, { countView: true });
    const title = profileSheetTitle(data);
    useEffect(() => {
        onTitle?.(title);
    }, [onTitle, title]);

    if (isLoading) return <LoadingScreen message={t('mobile.i18n_provider.loading')} />;

    if (error || !data) {
        return (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
                <Text style={{ fontSize: 18, fontWeight: '600', color: colors.text }}>
                    {t('mobile.profile_content.profile')}
                </Text>
                <View style={{ gap: 4 }}>
                    <Text style={{ color: colors.text }}>
                        <Text style={{ fontWeight: '600' }}>{t('mobile.profile_content.username')}: </Text>
                        {user?.user_name ?? user?.email ?? '—'}
                    </Text>
                    {user?.email ? (
                        <Text style={{ color: colors.text }}>
                            <Text style={{ fontWeight: '600' }}>{t('mobile.reset_password.label_email')}: </Text>
                            {user.email}
                        </Text>
                    ) : null}
                </View>
                <CommunicationPreferences />
            </ScrollView>
        );
    }

    return <PageRenderer page={data} />;
}
