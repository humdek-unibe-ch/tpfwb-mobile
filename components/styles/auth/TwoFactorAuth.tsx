/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import type { IStyleProps } from '@/components/renderer/types';
import { buildSectionClasses } from '@/styles/sectionClasses';
import { formatRateLimitMessage } from '@tpfwb/shared';
import { useInterpolatedField } from '@/components/renderer/useField';
import { verifyTwoFactor } from '@/services/authService';
import { MobileButton, MobileInput, MobileText } from '@/components/ui/adapters';
import { useAppColors } from '@/hooks/useAppColors';
import { useSystemText } from '@/providers/SystemTextsProvider';

/**
 * `two-factor-auth` verifies the one-time login code after a successful
 * password step. Built HeroUI-Native-first like `login`/`register`: title,
 * code input and submit render through the adapter seam
 * (`MobileText`/`MobileInput`/`MobileButton`) and colours resolve through theme
 * tokens (`useAppColors`), so it is legible in both dark and light. The style
 * exposes no authored colour field, so the button keeps the theme primary.
 */
export function TwoFactorAuth({ section, values }: IStyleProps): React.ReactElement {
    const colors = useAppColors();
    const t = useSystemText();
    const labelCode = useInterpolatedField(section, 'label_code', values) || t('mobile.error_screen.code');
    const labelSubmit = useInterpolatedField(section, 'label_submit', values) || t('mobile.error_screen.verify');
    const labelTitle = useInterpolatedField(section, 'title', values) || t('mobile.two_factor.title');
    const alertRateLimited = useInterpolatedField(section, 'alert_rate_limited', values) || t('mobile.login.alert_rate_limited', { minutes: '{minutes}' });
    const alertFail = useInterpolatedField(section, 'alert_fail', values) || t('mobile.two_factor.alert_fail');

    const params = useLocalSearchParams<{ challenge?: string }>();
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    const onSubmit = async (): Promise<void> => {
        if (!params.challenge) {
            setErr(alertFail);
            return;
        }
        setBusy(true);
        setErr(null);
        const res = await verifyTwoFactor({ challenge: params.challenge, code });
        setBusy(false);
        if (res.kind === 'ok') router.replace('/');
        else if (res.kind === 'rate-limited') setErr(formatRateLimitMessage(alertRateLimited, res.retryAfter));
        else if (res.kind === 'error') setErr(res.message || alertFail);
    };

    return (
        <View className={buildSectionClasses(section)} style={{ padding: 16, gap: 12 }}>
            {labelTitle ? <MobileText emphasis="title">{labelTitle}</MobileText> : null}
            <MobileInput
                label={labelCode}
                value={code}
                onChangeText={setCode}
                keyboardType="numeric"
                maxLength={6}
                isInvalid={!!err}
                accessibilityLabel={labelCode}
            />
            {err ? (
                <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.danger, fontSize: 13 }}>
                    {err}
                </Text>
            ) : null}
            <MobileButton
                label={busy ? '…' : labelSubmit}
                onPress={() => {
                    void onSubmit();
                }}
                variant="primary"
                isLoading={busy}
                fullWidth
            />
        </View>
    );
}
