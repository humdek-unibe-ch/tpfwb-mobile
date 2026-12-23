/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import type { IStyleProps } from '@/components/renderer/types';
import { buildSectionClasses } from '@/styles/sectionClasses';
import { useInterpolatedField } from '@/components/renderer/useField';
import { Children } from '@/components/renderer/Children';
import { useAuthStore } from '@/stores/authStore';
import { logout } from '@/services/authService';
import { CommunicationPreferences } from '@/components/styles/auth/CommunicationPreferences';
import { ProfileActivitySwitch } from '@/components/styles/auth/ProfileActivitySwitch';
import { useAppColors } from '@/hooks/useAppColors';
import { useSystemText } from '@/providers/SystemTextsProvider';

/**
 * The profile style displays the current user info, communication
 * preferences (issue #29), and a logout button. CMS-driven children are
 * rendered above the static info so editors can prepend extra forms
 * (e.g. "change password").
 */
export function Profile({ section, values }: IStyleProps): React.ReactElement {
    const t = useSystemText();
    const labelLogout = useInterpolatedField(section, 'label_logout', values) || t('mobile.profile.logout');
    const communicationTitle = useInterpolatedField(section, 'profile_communication_preferences_title', values) || undefined;
    const communicationDescription = useInterpolatedField(section, 'profile_communication_preferences_description', values) || undefined;
    const notificationsLabel = useInterpolatedField(section, 'profile_receive_notifications_label', values) || undefined;
    const emailsLabel = useInterpolatedField(section, 'profile_receive_emails_label', values) || undefined;
    const activityShareLabel = useInterpolatedField(section, 'activity_share_label', values) || t('mobile.profile.share_my_activity');
    const activityShareDescription = useInterpolatedField(section, 'activity_share_description', values) || t('mobile.profile.share_my_activity_description');
    const user = useAuthStore((s) => s.user);
    const colors = useAppColors();

    const onLogout = async (): Promise<void> => {
        await logout();
        router.replace('/login');
    };

    return (
        <View className={buildSectionClasses(section)} style={{ padding: 16 }}>
            <Children sections={(section as { children?: never }).children} values={values} />
            {user ? (
                <View style={{ marginVertical: 16 }}>
                    <Text style={{ fontSize: 18, fontWeight: '600', color: colors.text }}>{user.name ?? user.email}</Text>
                    <Text style={{ color: colors.textMuted }}>{user.email}</Text>
                </View>
            ) : null}
            <CommunicationPreferences
                title={communicationTitle}
                description={communicationDescription}
                notificationsLabel={notificationsLabel}
                emailsLabel={emailsLabel}
            />
            <ProfileActivitySwitch label={activityShareLabel} description={activityShareDescription} />
            <Pressable
                onPress={() => {
                    void onLogout();
                }}
                style={{ backgroundColor: '#fa5252', padding: 12, borderRadius: 4, marginTop: 10, alignItems: 'center' }}
            >
                <Text style={{ color: '#fff', fontWeight: '600' }}>{labelLogout}</Text>
            </Pressable>
        </View>
    );
}
