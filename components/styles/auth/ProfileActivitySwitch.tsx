/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Profile switch "Share my activity". Shown only when `activity.choice` is
 * `opt_in` or `opt_out`. A press sends `{ share }` to the preference route.
 */

import { useState } from 'react';
import { Switch, Text, View } from 'react-native';

import { activitySwitchVisible } from '@/components/renderer/activityTap';
import { saveActivityPreference } from '@/services/activityService';
import { useAppColors } from '@/hooks/useAppColors';
import { useAuthStore } from '@/stores/authStore';

interface IProfileActivitySwitchProps {
    label: string;
    description: string;
}

export function ProfileActivitySwitch({
    label,
    description,
}: IProfileActivitySwitchProps): React.ReactElement | null {
    const user = useAuthStore((s) => s.user);
    const setUser = useAuthStore((s) => s.setUser);
    const colors = useAppColors();
    const [saving, setSaving] = useState(false);

    if (!user || !activitySwitchVisible(user.activity?.choice)) {
        return null;
    }

    const share = user.activity?.share === true;

    const onChange = async (next: boolean): Promise<void> => {
        setSaving(true);
        try {
            const activity = await saveActivityPreference(next);
            if (activity) {
                setUser({ ...user, activity });
            }
        } finally {
            setSaving(false);
        }
    };

    return (
        <View style={{ marginTop: 16 }} accessible accessibilityLabel={label}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>{label}</Text>
            <Text style={{ color: colors.textMuted, marginTop: 4 }}>{description}</Text>
            <Switch
                value={share}
                disabled={saving}
                onValueChange={(next) => {
                    void onChange(next);
                }}
                accessibilityLabel={label}
            />
        </View>
    );
}
