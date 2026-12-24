/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Image style — uses `expo-image` instead of React Native's Image so we
 * get:
 *   - native disk + memory cache,
 *   - Blurhash placeholder support,
 *   - configurable transition + priority,
 *   - WebP / AVIF / SVG decoding.
 *
 * The backend may return a `blurhash` field per asset; if present we
 * pass it as the placeholder.
 *
 * Fallback (mirrors Mantine `Image.fallbackSrc`): swap to `fallback_src` when
 * the main source can't load. expo-image's `onError` is unreliable on web (the
 * source can 404 around hydration and its cross-dissolve swaps the underlying
 * `<img>`), so we detect failure deterministically with `Image.prefetch`, which
 * rejects when the source can't load on both native and web — and, unlike
 * `fetch`, is not subject to CORS for cross-origin assets. On native it sends
 * the same auth header as the image itself, so a restricted asset is not
 * mistaken for a broken one. The web build of `Image.prefetch` cannot send
 * headers, so there the check is skipped for a request that needs one and
 * `onError` is the only trigger.
 */

import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Image, type ImageContentFit } from 'expo-image';

import type { IStyleProps } from '@/components/renderer/types';
import { buildSectionClasses } from '@/styles/sectionClasses';
import { readField, readNumberField, useInterpolatedField } from '@/components/renderer/useField';
import { useAssetSource } from '@/components/renderer/useAssetSource';
import { RADIUS_PX } from '@tpfwb/shared';
import type { TCanonicalRadius } from '@tpfwb/shared';

const FIT_MAP: Record<string, ImageContentFit> = {
    cover: 'cover',
    contain: 'contain',
    fill: 'fill',
    none: 'none',
    'scale-down': 'scale-down',
};

export function ImageStyle({ section, values }: IStyleProps): React.ReactElement | null {
    const src = useInterpolatedField(section, 'img_src', values);
    const alt = useInterpolatedField(section, 'alt', values);
    const fallback = useInterpolatedField(section, 'fallback_src', values);
    const blurhash = readField<string>(section, 'blurhash') ?? readField<string>(section, 'web_image_blurhash');
    const radius = readField<string>(section, 'radius') ?? 'sm';
    const fit = (readField<string>(section, 'web_image_fit') ?? 'cover');
    const width = readNumberField(section, 'web_width');
    const height = readNumberField(section, 'web_height') ?? 200;
    const [errored, setErrored] = useState(false);

    const primary = useAssetSource(src);
    const fallbackSource = useAssetSource(fallback);
    const sourceKey = `${primary?.uri ?? ''}|${fallback ?? ''}`;
    const [seenSourceKey, setSeenSourceKey] = useState(sourceKey);
    if (seenSourceKey !== sourceKey) {
        setSeenSourceKey(sourceKey);
        setErrored(false);
    }

    // Only preflight when a fallback is configured. `Image.prefetch` resolves on
    // success and rejects when the asset can't load, so a 404 deterministically
    // flips to the fallback regardless of the expo-image/web onError quirks.
    useEffect(() => {
        if (!fallback || !primary) return undefined;
        let cancelled = false;
        if (Platform.OS === 'web' && primary.headers) return undefined;
        Image.prefetch(primary.uri, { headers: primary.headers })
            .then((ok) => { if (!cancelled && ok === false) setErrored(true); })
            .catch(() => { if (!cancelled) setErrored(true); });
        return () => { cancelled = true; };
    }, [primary, fallback]);

    if (!primary) return null;

    const activeSource = errored && fallbackSource ? fallbackSource : primary;

    return (
        <Image
            // Remount when we swap to the fallback so expo-image's cross-dissolve
            // doesn't keep the failed source's <img> lingering (hidden) in the DOM.
            key={errored && fallback ? 'fallback' : 'primary'}
            accessibilityLabel={alt}
            source={activeSource}
            placeholder={blurhash ? { blurhash } : undefined}
            onError={() => { if (fallback && !errored) setErrored(true); }}
            contentFit={FIT_MAP[fit] ?? 'cover'}
            transition={150}
            cachePolicy="memory-disk"
            className={buildSectionClasses(section)}
            style={{ width: width ?? '100%', height, borderRadius: RADIUS_PX[radius as TCanonicalRadius] ?? 4 }}
        />
    );
}
