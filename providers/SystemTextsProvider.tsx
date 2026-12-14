/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Reads the app's system texts once per server and language and hands them to every built-in label through
 * `useSystemText()` (see `services/systemTexts.ts`). The generated English shows until the answer is there, so a
 * label is never empty. The same answer serves the plugin host's `text` (`<pluginId>.<key>` entries with
 * `audience: mobile` come with it).
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';

import { setCurrentSystemTexts, systemTextOf, systemTextsQueryOptions, type TSystemText } from '@/services/systemTexts';
import { fetchSystemTexts } from '@/services/systemTextsService';
import { useLanguageStore } from '@/stores/languageStore';
import { useServerStore } from '@/stores/serverStore';

const SystemTextsContext = createContext<Readonly<Record<string, string>> | null>(null);

interface ISystemTextsProviderProps {
    children: ReactNode;
}

export function SystemTextsProvider({ children }: ISystemTextsProviderProps): ReactNode {
    const languageId = useLanguageStore((s) => s.languageId);
    const locale = useLanguageStore((s) => s.locale);
    const serverUrl = useServerStore((s) => s.serverUrl);
    const serverHydrated = useServerStore((s) => s.hydrated);

    const { data } = useQuery({
        ...systemTextsQueryOptions(languageId, serverUrl, locale, fetchSystemTexts),
        enabled: Boolean(serverUrl) && serverHydrated,
    });
    const texts = data?.texts ?? null;
    // Set while rendering, not in an effect: a plugin below reads `host.text` in this same render.
    setCurrentSystemTexts(texts);

    return <SystemTextsContext.Provider value={texts}>{children}</SystemTextsContext.Provider>;
}

/** The text of a built-in label: the server's, else the generated English. */
export function useSystemText(): TSystemText {
    const texts = useContext(SystemTextsContext);
    return useMemo(() => systemTextOf(texts), [texts]);
}
