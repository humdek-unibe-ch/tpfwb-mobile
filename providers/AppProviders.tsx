/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Composes every root provider in the right order:
 *
 *   ErrorBoundary
 *     └─ ServerProvider                (sets baseURL)
 *        └─ QueryProvider              (TanStack Query)
 *           └─ I18nProvider            (locale match, depends on QueryClient)
 *              └─ SystemTextsProvider  (built-in labels, `GET /texts/mobile`)
 *                 └─ ThemeProvider     (HeroUI Native)
 *                    └─ AuthProvider   (refresh-token bootstrap)
 *                       └─ SessionSyncProvider
 *                          └─ ActivityProvider
 *                             └─ children (router)
 */

import { type ReactNode } from 'react';

import { ActivityProvider } from './ActivityProvider';
import { AuthProvider } from './AuthProvider';
import { ErrorBoundary } from './ErrorBoundary';
import { I18nProvider } from './I18nProvider';
import { NativeBootstrap } from './NativeBootstrap';
import { QueryProvider } from './QueryProvider';
import { SessionSyncProvider } from './SessionSyncProvider';
import { SystemTextsProvider } from './SystemTextsProvider';
import { ServerProvider } from './ServerProvider';
import { ThemeProvider } from './ThemeProvider';

interface IAppProvidersProps {
    children: ReactNode;
}

export function AppProviders({ children }: IAppProvidersProps): ReactNode {
    return (
        <ErrorBoundary>
            <ServerProvider>
                <QueryProvider>
                    <I18nProvider>
                        <SystemTextsProvider>
                            <ThemeProvider>
                                <AuthProvider>
                                    <SessionSyncProvider>
                                        <ActivityProvider>
                                            <NativeBootstrap />
                                            {children}
                                        </ActivityProvider>
                                    </SessionSyncProvider>
                                </AuthProvider>
                            </ThemeProvider>
                        </SystemTextsProvider>
                    </I18nProvider>
                </QueryProvider>
            </ServerProvider>
        </ErrorBoundary>
    );
}
