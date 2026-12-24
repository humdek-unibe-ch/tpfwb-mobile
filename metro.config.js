/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Metro config — extended for:
 *   - Uniwind 1.6 Metro transformer (`withUniwindConfig`).
 *   - Workspace-style consumption of `@tpfwb/shared` via a `file:` dep
 *     (no symlink needed; Metro resolves through the package.json).
 *
 * If you switch to a true monorepo, watchFolders should include the
 * shared package root and `disableHierarchicalLookup` should remain off.
 *
 * `withUniwindConfig` MUST be the outermost wrapper.
 */

const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');
const path = require('path');

const projectRoot = __dirname;
const sharedRoot = path.resolve(projectRoot, '..', 'tpfwb-shared');
const fs = require('fs');

/*
 * Keep Tailwind's native module loaded in the main process. Metro loads it (through Uniwind) in worker
 * threads and ends them after bundling; Windows then unloads the DLL while its own threads still run,
 * and about one web build in three died with 0xC0000005 before `dist/index.html` was written.
 */
require(require.resolve('@tailwindcss/oxide', { paths: [path.dirname(require.resolve('uniwind/metro'))] }));

const config = getDefaultConfig(projectRoot);

/*
 * Mobile UI tier selection (OSS vs paid HeroUI Pro).
 *
 * The app imports UI primitives from the stable `@tpfwb/mobile_pro_ui`
 * specifier. By default it resolves to the in-repo OSS adapters; a Pro
 * build sets `TPFWB_MOBILE_UI_TIER=pro` and `TPFWB_MOBILE_PRO_UI_PATH`
 * (pointing at the private `tpfwb-mobile_pro_ui` checkout that lives
 * side-by-side with this repo). The HeroUI Pro token is used only in the
 * private CI that installs/builds that package — never in this repo or its
 * runtime image.
 */
const uiTier = process.env.TPFWB_MOBILE_UI_TIER === 'pro' ? 'pro' : 'oss';
const ossAdaptersPath = path.resolve(projectRoot, 'components', 'ui', 'adapters', 'oss');
const proAdaptersPath = process.env.TPFWB_MOBILE_PRO_UI_PATH
    ? path.resolve(projectRoot, process.env.TPFWB_MOBILE_PRO_UI_PATH)
    : path.resolve(projectRoot, '..', 'tpfwb-mobile_pro_ui');
const mobileProUiResolvedPath = uiTier === 'pro' ? proAdaptersPath : ossAdaptersPath;

// Only add shared workspace folder if it exists (local development).
// In Docker builds, @tpfwb/shared is installed via npm.
const hasLocalShared = fs.existsSync(sharedRoot);
if (hasLocalShared) {
    config.watchFolders = [sharedRoot];
}

config.resolver = {
    ...config.resolver,
    nodeModulesPaths: hasLocalShared
        ? [
            path.resolve(projectRoot, 'node_modules'),
            path.resolve(sharedRoot, 'node_modules'),
        ]
        : [path.resolve(projectRoot, 'node_modules')],
    extraNodeModules: {
        ...(config.resolver && config.resolver.extraNodeModules),
        '@tpfwb/mobile_pro_ui': mobileProUiResolvedPath,
    },
};

module.exports = withUniwindConfig(config, {
    cssEntryFile: './global.css',
    dtsFile: './uniwind-types.d.ts',
});
