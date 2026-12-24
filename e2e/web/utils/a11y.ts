/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Accessibility assertion for the mobile web build. axe-core audits the whole page and fails on any
 * `serious` or `critical` WCAG 2.0/2.1 A/AA violation. Lower-impact findings are logged and do not block.
 *
 * A finding that React Native Web causes and the app cannot change is excluded by selector, with the
 * reason beside it.
 */
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const BLOCKING_IMPACTS = new Set(['serious', 'critical']);

/**
 * Findings the app cannot change. HeroUI Native's Switch sets `aria-valuetext` on `role="switch"`;
 * axe rejects that attribute on a switch, and the library draws the attribute itself.
 */
const RN_WEB_EXCLUSIONS: { selector: string; reason: string }[] = [
    {
        selector: '.switch__root',
        reason: 'HeroUI Native Switch sets aria-valuetext on role=switch; axe does not allow that attribute there',
    },
];

export async function expectNoSeriousA11yViolations(page: Page, label: string): Promise<void> {
    let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
    for (const exclusion of RN_WEB_EXCLUSIONS) {
        builder = builder.exclude(exclusion.selector);
    }
    const results = await builder.analyze();

    const blocking = results.violations.filter((v) => v.impact != null && BLOCKING_IMPACTS.has(v.impact));

    if (results.violations.length > 0) {
        // eslint-disable-next-line no-console -- e2e diagnostic output to surface a11y violations during test runs
        console.log(`[a11y] ${label}: ${results.violations.length} violation(s), ${blocking.length} blocking.`);
        for (const violation of results.violations) {
            // eslint-disable-next-line no-console -- e2e diagnostic output
            console.log(`  [${violation.impact}] ${violation.id}: ${violation.nodes.length} node(s)`);
        }
    }

    const summary = blocking
        .map((v) => `  - [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} node(s)) ${v.helpUrl}`)
        .join('\n');

    expect(blocking, `Serious/critical accessibility violations on ${label}:\n${summary}`).toHaveLength(0);
}
