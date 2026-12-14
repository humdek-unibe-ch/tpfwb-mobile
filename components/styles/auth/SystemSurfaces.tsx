/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * System / error surfaces: `no-access`, `not-found`, `missing`.
 *
 * They render an accessible message card from the section's `title` /
 * `message` content fields (interpolated against the page values), matching
 * the shared `INoAccessStyle` / `INotFoundStyle` / `IMissingStyle` contracts.
 * The corner radius honours `radius`. The presentation fields (`color` /
 * `web_shadow` / `variant` button variant) are not read on mobile; a plain
 * accessible RN surface is the documented fallback.
 *
 * The `version` style ("about the platform") lives in `./Version.tsx`.
 */
import { View, Text } from 'react-native';
import type { IStyleProps } from '@/components/renderer/types';
import { buildSectionClasses } from '@/styles/sectionClasses';
import { useInterpolatedField } from '@/components/renderer/useField';
import { mobileStyleProps } from '@/components/ui/mobileStyleProps';
import { useAppColors } from '@/hooks/useAppColors';
import { useSystemText } from '@/providers/SystemTextsProvider';
import type { TMobileSystemTextKey } from '@tpfwb/shared';

interface ISystemSurfaceProps extends IStyleProps {
    /** The system text shown when the section sets no title. */
    defaultTitleKey: TMobileSystemTextKey;
}

function SystemSurface({ section, values, defaultTitleKey }: ISystemSurfaceProps): React.ReactElement {
    const t = useSystemText();
    const title = useInterpolatedField(section, 'title', values, t(defaultTitleKey));
    const message = useInterpolatedField(section, 'message', values);
    const radius = mobileStyleProps(section).radiusPx ?? 12;
    const colors = useAppColors();

    return (
        <View
            className={buildSectionClasses(section)}
            style={{
                borderRadius: radius,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surfaceMuted,
                padding: 20,
                marginVertical: 8,
                gap: 8,
            }}
        >
            <Text accessibilityRole="header" style={{ fontWeight: '700', fontSize: 18, color: colors.text }}>
                {title}
            </Text>
            {message ? (
                <Text style={{ fontSize: 15, lineHeight: 22, color: colors.textMuted }}>{message}</Text>
            ) : null}
        </View>
    );
}

export function NoAccess(props: IStyleProps): React.ReactElement {
    return <SystemSurface {...props} defaultTitleKey="mobile.system_surfaces.no_access_title" />;
}

export function NotFound(props: IStyleProps): React.ReactElement {
    return <SystemSurface {...props} defaultTitleKey="mobile.system_surfaces.not_found_title" />;
}

export function Missing(props: IStyleProps): React.ReactElement {
    return <SystemSurface {...props} defaultTitleKey="mobile.system_surfaces.missing_title" />;
}
