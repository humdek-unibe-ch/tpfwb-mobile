/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import type { IPluginStylePage } from '@tpfwb/shared/plugin-sdk';

/**
 * The values every section of a page receives (core and plugin styles). Not
 * user-facing `{{interpolation}}` tokens: renderers read them to talk to the
 * backend about their page, and plugin styles that draw their own UI (the
 * SurveyJS WebView) follow the app's language and light/dark mode with them.
 */
export function pageValues(
    page: { id: number; keyword: string; route_params?: Record<string, string> | null },
    locale: string | null | undefined,
    isDark: boolean,
): Record<string, unknown> {
    return {
        // `register` posts the page so the server can find its section and registration policy.
        page_id: page.id,
        page_keyword: page.keyword,
        language: locale ?? 'en',
        // The app's own Light/Dark/Auto setting, resolved (Auto follows the phone).
        color_scheme: isDark ? 'dark' : 'light',
        // The declared route parameters (`/team/{record_id}` -> { record_id: '3' }): a form list
        // repeats them in its request, because the layout of a record can read `{{route.record_id}}`.
        page_route_params: page.route_params ?? null,
    };
}

/**
 * The typed page a plugin style gets (`IPluginStylePage`, the same shape the
 * web host passes), built from the page's values, so plugins read the page,
 * language and light/dark mode from the plugin SDK instead of `values` keys.
 */
export function pluginStylePage(values: Record<string, unknown>, languageId: number | null, preview: boolean): IPluginStylePage {
    const id = Number(values.page_id);
    const routeParams: Record<string, string> = {};
    const raw = values.page_route_params;
    if (raw && typeof raw === 'object') {
        for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
            if (typeof value === 'string') routeParams[key] = value;
        }
    }
    return {
        id: Number.isInteger(id) && id > 0 ? id : null,
        languageId,
        locale: typeof values.language === 'string' && values.language !== '' ? values.language : null,
        colorScheme: values.color_scheme === 'dark' ? 'dark' : 'light',
        preview,
        routeParams,
    };
}
