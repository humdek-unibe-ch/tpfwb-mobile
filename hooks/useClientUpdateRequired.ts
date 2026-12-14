/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { useEffect, useState } from 'react';

import { getClientUpdateController } from '@/services/clientUpdate';
import type { IClientVersionInfo } from '@tpfwb/shared';

/** Subscribe to the blocking update-required state. */
export function useClientUpdateRequired(): IClientVersionInfo | null {
    const controller = getClientUpdateController();
    const [info, setInfo] = useState<IClientVersionInfo | null>(() => controller.getUpdateRequired());

    useEffect(() => {
        setInfo(controller.getUpdateRequired());
        return controller.subscribe(() => {
            setInfo(controller.getUpdateRequired());
        });
    }, [controller]);

    return info;
}
