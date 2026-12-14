/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { View } from 'react-native';
import type { IStyleProps } from '@/components/renderer/types';
import { readField } from '@/components/renderer/useField';
import { SPACING_PX } from '@tpfwb/shared';
import type { TCanonicalSpacing } from '@tpfwb/shared';

export function Space({ section }: IStyleProps): React.ReactElement {
    const size = readField<string>(section, 'size') ?? 'md';
    const orientation = readField<string>(section, 'orientation') ?? 'vertical';
    const px = SPACING_PX[size as TCanonicalSpacing] ?? 16;
    return <View style={orientation === 'horizontal' ? { width: px } : { height: px }} />;
}
