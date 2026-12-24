/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Loads a video's WebVTT captions file. The file is an asset, so a restricted one needs the person's
 * bearer token, the same header `assetSource` puts on image, video and audio requests. A failed
 * download returns no cues: the video still plays, without captions.
 */
import { activeCueText, parseWebVtt, type IWebVttCue } from '@tpfwb/shared';

export async function fetchCaptions(url: string, headers: Record<string, string>): Promise<IWebVttCue[]> {
    try {
        const response = await fetch(url, { headers });
        if (!response.ok) return [];
        return parseWebVtt(await response.text());
    } catch {
        return [];
    }
}

/** Caption on screen at the player's current second; empty when no cue covers that second. */
export function captionOfPlayer(cues: readonly IWebVttCue[], player: { currentTime: number }): string {
    return activeCueText(cues, player.currentTime);
}
