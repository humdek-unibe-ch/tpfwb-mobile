/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { useMemo } from 'react';
import type { IMobilePluginStyleProps } from '@tpfwb/shared/plugin-sdk';

import { useSystemText } from '@/providers/SystemTextsProvider';
import { resolvePreviewRequest } from '@/services/previewPolicy';
import { useAuthStore } from '@/stores/authStore';
import { useDevModeStore } from '@/stores/devModeStore';
import { useLanguageStore } from '@/stores/languageStore';
import { pluginStylePage } from './pageValues';
import type { IStyleProps } from './types';

interface IPluginStyleHostProps extends IStyleProps {
    component: React.ComponentType<IMobilePluginStyleProps>;
}

/**
 * Draws a plugin style with the typed page it is on (`IPluginStylePage`: id,
 * language, light/dark mode, preview, route), as the web host's
 * `PluginStyleHost` does. Only plugin sections render this.
 */
export function PluginStyleHost({ component: Component, section, values }: IPluginStyleHostProps): React.ReactElement {
    const languageId = useLanguageStore((s) => s.languageId);
    const previewMode = useDevModeStore((s) => s.previewMode);
    const accessToken = useAuthStore((s) => s.accessToken);
    const preview = resolvePreviewRequest(previewMode, Boolean(accessToken));
    const page = useMemo(() => pluginStylePage(values, languageId, preview), [values, languageId, preview]);
    // Subscribed so the plugin draws again when the system texts behind `host.text` change.
    useSystemText();

    return <Component section={section as unknown as Record<string, unknown>} values={values} page={page} />;
}
