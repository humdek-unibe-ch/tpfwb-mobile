/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { createContext, useContext, useId, type ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { TrueSheetProvider } from '@lodev09/react-native-true-sheet';
import { PortalHost } from 'heroui-native/portal';

const ModalPortalContext = createContext<string | undefined>(undefined);

/** The portal host of the sheet around the caller; undefined outside a sheet (then the root host is used). */
export function useModalPortalHost(): string | undefined {
    return useContext(ModalPortalContext);
}

/**
 * Put this directly inside a React Native Modal. The root portal host lies under a Modal, so an option list
 * opened in it could not be tapped (F778). Dialog and popover lists use the portal host named here.
 * A bottom-sheet list is a TrueSheet: on web it portals into the nearest TrueSheetProvider, which
 * HeroUINativeProvider mounts at the root, also under the Modal. This provider therefore mounts its
 * own TrueSheetProvider, so that sheet portals inside the Modal. On native the provider is a
 * pass-through. Android also needs a gesture root inside each Modal.
 */
export function ModalPortalProvider({ children }: { children: ReactNode }): React.ReactElement {
    const hostName = `tpfwb-modal-${useId()}`;
    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <ModalPortalContext.Provider value={hostName}>
                <TrueSheetProvider>
                    {children}
                    <PortalHost name={hostName} />
                </TrueSheetProvider>
            </ModalPortalContext.Provider>
        </GestureHandlerRootView>
    );
}
