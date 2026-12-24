/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { useEvent } from 'expo';
import { Text, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { IStyleProps } from '@/components/renderer/types';
import { buildSectionClasses } from '@/styles/sectionClasses';
import { readBooleanField, readField } from '@/components/renderer/useField';
import { useAssetSource } from '@/components/renderer/useAssetSource';
import { MediaTranscript } from '@/components/styles/media/MediaTranscript';
import { useAppColors } from '@/hooks/useAppColors';
import { useCaptions } from '@/hooks/useCaptions';
import { useSystemText } from '@/providers/SystemTextsProvider';
import { captionOfPlayer } from '@/services/captions';

/** Room for the player's own buttons and progress bar: the caption stays above them and takes no touches. */
const CONTROLS_HEIGHT = 64;

export function VideoStyle({ section }: IStyleProps): React.ReactElement | null {
    const colors = useAppColors();
    const t = useSystemText();
    const src = useAssetSource(readField<string>(section, 'video_src'));
    const captionsSrc = readField<string>(section, 'captions_src') ?? undefined;
    const cues = useCaptions(captionsSrc);
    const transcript = readField<string>(section, 'transcript');
    const alt = readField<string>(section, 'alt');

    // Playback toggles (common fields, '0' | '1'); controls default ON.
    const controls = readBooleanField(section, 'has_controls', true);
    const loop = readBooleanField(section, 'media_loop', false);
    const autoplay = readBooleanField(section, 'media_autoplay', false);
    // Browsers/OS require muted for autoplay, so force it on when autoplay is set.
    const muted = readBooleanField(section, 'media_muted', false) || autoplay;

    const player = useVideoPlayer(src ?? null, (p) => {
        if (!src) return;
        p.loop = loop;
        p.muted = muted;
        p.timeUpdateEventInterval = 0.25;
        if (autoplay) p.play();
    });
    // Touch the status event to keep the player alive across re-renders.
    useEvent(player, 'statusChange', { status: 'idle' });
    const time = useEvent(player, 'timeUpdate');
    const caption = captionOfPlayer(cues, { currentTime: time?.currentTime ?? player.currentTime });

    if (!src) {
        return (
            <View className={buildSectionClasses(section)} style={{ padding: 12, backgroundColor: colors.surfaceMuted, borderRadius: 4 }}>
                <Text style={{ color: colors.textFaint }}>{t('mobile.video.no_source')}</Text>
                <MediaTranscript html={transcript} />
            </View>
        );
    }

    return (
        <View className={buildSectionClasses(section)}>
            <View style={{ width: '100%', height: 220, borderRadius: 4, overflow: 'hidden' }}>
                <VideoView
                    style={{ width: '100%', height: 220 }}
                    player={player}
                    nativeControls={controls}
                    fullscreenOptions={{ enable: true }}
                    allowsPictureInPicture
                    accessibilityLabel={alt || undefined}
                />
                {caption !== '' ? (
                    <View
                        style={{
                            position: 'absolute',
                            left: 8,
                            right: 8,
                            bottom: controls ? CONTROLS_HEIGHT : 8,
                            pointerEvents: 'none',
                        }}
                    >
                        <Text
                            accessibilityLiveRegion="polite"
                            style={{
                                color: '#ffffff',
                                backgroundColor: 'rgba(0,0,0,0.75)',
                                paddingVertical: 4,
                                paddingHorizontal: 8,
                                textAlign: 'center',
                            }}
                        >
                            {caption}
                        </Text>
                    </View>
                ) : null}
            </View>
            <MediaTranscript html={transcript} />
        </View>
    );
}
