/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Splits a transcript's rich text into paragraphs. The page editor stores the field as HTML; the app
 * cannot draw HTML, so each block becomes a list of inline runs that `InlineText` draws. Empty
 * pieces are dropped. An empty field (`null`, `''`, or markup with no words) yields no paragraphs.
 */
import { parseInlineRich, type IInlineNode } from '@/components/renderer/sanitizeContent';

const BLOCK_END = /<\/(?:p|div|li|h[1-6]|blockquote)>/gi;
const LINE_BREAK = /<br\s*\/?>/gi;

export function transcriptParagraphs(html: string | null | undefined): IInlineNode[][] {
    if (html == null || html === '') return [];

    const marked = String(html).replace(LINE_BREAK, '\n').replace(BLOCK_END, (tag) => `${tag}\n`);
    const paragraphs: IInlineNode[][] = [];
    for (const piece of marked.split('\n')) {
        const nodes = parseInlineRich(piece);
        if (nodes.length > 0) paragraphs.push(nodes);
    }
    return paragraphs;
}
