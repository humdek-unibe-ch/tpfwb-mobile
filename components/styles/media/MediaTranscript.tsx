/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { InlineText } from '@/components/renderer/InlineText';
import { transcriptParagraphs } from '@/components/styles/media/transcriptParagraphs';
import { useAppColors } from '@/hooks/useAppColors';
import { useSystemText } from '@/providers/SystemTextsProvider';

interface IMediaTranscriptProps {
    html: string | null | undefined;
}

/** Expandable transcript under a video or audio. No paragraphs: nothing is drawn. */
export function MediaTranscript({ html }: IMediaTranscriptProps): React.ReactElement | null {
    const colors = useAppColors();
    const t = useSystemText();
    const paragraphs = transcriptParagraphs(html);
    const [expanded, setExpanded] = useState(false);
    const label = t('mobile.media.transcript');

    if (paragraphs.length === 0) return null;

    return (
        <View style={{ marginTop: 8 }}>
            <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                accessibilityLabel={label}
                onPress={() => setExpanded((open) => !open)}
                style={{ alignSelf: 'flex-start', paddingVertical: 6 }}
            >
                <Text style={{ color: colors.primary, fontWeight: '600' }}>{label}</Text>
            </Pressable>
            {expanded
                ? paragraphs.map((nodes, index) => (
                    <View key={index} style={{ marginTop: index === 0 ? 4 : 8 }}>
                        <InlineText nodes={nodes} linkColor={colors.primary} style={{ color: colors.text }} />
                    </View>
                ))
                : null}
        </View>
    );
}
