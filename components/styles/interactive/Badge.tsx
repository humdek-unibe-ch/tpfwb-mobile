/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { Text, View } from 'react-native';
import type { IStyleProps } from '@/components/renderer/types';
import { buildSectionClasses } from '@/styles/sectionClasses';
import { readBooleanField, useInterpolatedField, withPlaceholder } from '@/components/renderer/useField';
import { FONT_SIZE_PX } from '@tpfwb/shared';
import { mobileStyleProps, mobileIntentPalette } from '@/components/ui/mobileStyleProps';
import { useSystemText } from '@/providers/SystemTextsProvider';

const SIZE_PADDING: Record<'sm' | 'md' | 'lg', { px: number; py: number; fs: number }> = {
    sm: { px: 8, py: 2, fs: (FONT_SIZE_PX.xs ?? 12) },
    md: { px: 10, py: 3, fs: (FONT_SIZE_PX.sm ?? 14) },
    lg: { px: 12, py: 4, fs: (FONT_SIZE_PX.md ?? 16) },
};

/** Fixed diameter (px) for the circular badge variant, keyed by shared size. */
const CIRCLE_DIAMETER: Record<'sm' | 'md' | 'lg', number> = { sm: 18, md: 22, lg: 26 };

/**
 * Badge — HeroUI Native OSS has no Badge primitive, so this is the OSS fallback:
 * a compact status pill rendered with React Native, but driven entirely by the
 * shared semantic field model (`intent` -> color, `size`, `radius`) through the
 * shared mapper. `mobile_*` overrides would slot in here for native-only tweaks.
 *
 * HeroUI Native **Pro** override (RF-25): `Badge`. The Pro mobile build
 * (`@tpfwb/mobile_pro_ui`) swaps in the real component via the adapter seam;
 * the OSS build keeps this fallback. Same CMS fields either way.
 */
export function Badge({ section, values }: IStyleProps): React.ReactElement {
    const t = useSystemText();
    const label = withPlaceholder(useInterpolatedField(section, 'label', values), t('mobile.badge.badge'));
    const resolved = mobileStyleProps(section);
    const { palette, variant } = mobileIntentPalette(section, 'light');
    const size = resolved.size ?? 'sm';
    const padding = SIZE_PADDING[size];
    const circle = readBooleanField(section, 'circle', false);
    // `circle` renders a fixed-diameter dot (counts/initials); otherwise the
    // pill honours the shared radius (default fully rounded).
    const diameter = CIRCLE_DIAMETER[size];
    const radius = circle ? diameter / 2 : (resolved.radiusPx ?? 9999);

    return (
        <View
            accessibilityRole="text"
            accessibilityLabel={label}
            className={buildSectionClasses(section)}
            style={{
                backgroundColor: palette.background,
                borderColor: palette.border,
                borderWidth: palette.borderWidth,
                paddingHorizontal: circle ? 0 : padding.px,
                paddingVertical: circle ? 0 : padding.py,
                borderRadius: radius,
                alignSelf: 'flex-start',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: circle ? 0 : 4,
                ...(circle ? { width: diameter, height: diameter } : {}),
            }}
        >
            {variant === 'dot' ? (
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: palette.accent }} />
            ) : null}
            <Text
                style={{
                    color: palette.foreground,
                    fontSize: padding.fs - 2,
                    fontWeight: '700',
                    letterSpacing: 0.4,
                    textTransform: 'uppercase',
                }}
            >
                {label}
            </Text>
        </View>
    );
}
