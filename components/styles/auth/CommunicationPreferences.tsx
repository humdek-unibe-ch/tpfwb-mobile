/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Communication preference toggles (issue #29).
 *
 * Lets the signed-in user control whether the backend may send them scheduled
 * notifications and (non-system) emails. The backend delivery preference is
 * independent of the OS push-notification permission: turning the notifications
 * switch on here does NOT request OS permission, and turning it off
 * does NOT delete the device push token — the scheduled-job executor enforces
 * the preference at send time.
 */

import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';

import { updateCommunicationPreferences } from '@/services/userService';
import { useAuthStore } from '@/stores/authStore';
import { useAppColors } from '@/hooks/useAppColors';
import { useSystemText } from '@/providers/SystemTextsProvider';

interface ICommunicationPreferencesProps {
    /** Optional section title override (CMS copy). */
    title?: string;
    /** Optional helper text override (CMS copy). */
    description?: string;
    notificationsLabel?: string;
    emailsLabel?: string;
}

export function CommunicationPreferences({
    title,
    description,
    notificationsLabel,
    emailsLabel,
}: ICommunicationPreferencesProps): React.ReactElement | null {
    const t = useSystemText();
    const user = useAuthStore((s) => s.user);
    const setUser = useAuthStore((s) => s.setUser);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(false);
    const colors = useAppColors();

    if (!user) {
        return null;
    }

    const persist = async (receivesNotifications: boolean, receivesEmails: boolean): Promise<void> => {
        setSaving(true);
        setError(false);
        try {
            const updated = await updateCommunicationPreferences(receivesNotifications, receivesEmails);
            if (updated) {
                setUser(updated);
            }
        } catch {
            setError(true);
        } finally {
            setSaving(false);
        }
    };

    return (
        <View style={styles.container} accessible accessibilityLabel={title ?? t('mobile.communication_preferences.communication_preferences')}>
            <Text style={[styles.title, { color: colors.text }]}>
                {title ?? t('mobile.communication_preferences.communication_preferences')}
            </Text>
            <Text style={[styles.description, { color: colors.textMuted }]}>
                {description ?? t('mobile.communication_preferences.choose_which_messages_receive')}
            </Text>

            <View style={styles.row}>
                <Text style={[styles.label, { color: colors.text }]}>
                    {notificationsLabel ?? t('mobile.communication_preferences.receive_notifications')}
                </Text>
                <Switch
                    value={user.receives_notifications ?? false}
                    disabled={saving}
                    onValueChange={(value) => persist(value, user.receives_emails ?? false)}
                    accessibilityLabel={notificationsLabel ?? t('mobile.communication_preferences.receive_notifications')}
                />
            </View>

            <View style={styles.row}>
                <Text style={[styles.label, { color: colors.text }]}>
                    {emailsLabel ?? t('mobile.communication_preferences.receive_emails')}
                </Text>
                <Switch
                    value={user.receives_emails ?? false}
                    disabled={saving}
                    onValueChange={(value) => persist(user.receives_notifications ?? false, value)}
                    accessibilityLabel={emailsLabel ?? t('mobile.communication_preferences.receive_emails')}
                />
            </View>

            {saving ? <ActivityIndicator accessibilityLabel={t('mobile.communication_preferences.saving')} /> : null}
            {error ? (
                <Text style={[styles.error, { color: colors.danger }]} accessibilityLiveRegion="polite">
                    {t('mobile.communication_preferences.could_not_update_preferences')}
                </Text>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        marginTop: 16,
        gap: 8,
    },
    title: {
        fontSize: 16,
        fontWeight: '600',
    },
    description: {
        fontSize: 13,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 4,
    },
    label: {
        fontSize: 15,
        flexShrink: 1,
        paddingRight: 12,
    },
    error: {
        fontSize: 13,
    },
});
