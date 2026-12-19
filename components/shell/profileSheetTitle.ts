/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Title of the profile sheet: the page title, else the first profile
 * section's `profile_title`, with tags removed. `null` when neither is
 * there, so the caller can keep the word it shows today.
 */

export interface IProfileTitleSource {
    title?: string | null;
    sections?: readonly unknown[];
}

export function profileSheetTitle(page: IProfileTitleSource | null | undefined): string | null {
    if (page == null) {
        return null;
    }
    const pageTitle = typeof page.title === 'string' ? page.title.trim() : '';
    if (pageTitle !== '') {
        return pageTitle;
    }
    return titleFromSections(page.sections) ?? null;
}

/** `undefined` means no profile section in this list; `null` means one was found without a title. */
function titleFromSections(sections: readonly unknown[] | undefined): string | null | undefined {
    if (!Array.isArray(sections)) {
        return undefined;
    }
    for (const section of sections) {
        const found = titleFromSection(section);
        if (found !== undefined) {
            return found;
        }
    }
    return undefined;
}

function titleFromSection(section: unknown): string | null | undefined {
    if (section === null || typeof section !== 'object') {
        return undefined;
    }
    const node = section as {
        style_name?: unknown;
        profile_title?: unknown;
        children?: unknown;
    };
    if (node.style_name === 'profile') {
        const content = profileTitleContent(node.profile_title);
        if (content === null) {
            return null;
        }
        const text = content.replace(/<[^>]*>/g, '').trim();
        return text === '' ? null : text;
    }
    if (Array.isArray(node.children)) {
        return titleFromSections(node.children);
    }
    return undefined;
}

function profileTitleContent(profileTitle: unknown): string | null {
    if (profileTitle === null || typeof profileTitle !== 'object') {
        return null;
    }
    const content = (profileTitle as { content?: unknown }).content;
    return typeof content === 'string' ? content : null;
}
