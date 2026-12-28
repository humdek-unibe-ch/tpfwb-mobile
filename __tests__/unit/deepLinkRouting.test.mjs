/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Unit tests for the pure deep-link classifier (`native/deepLinkRouting.ts`).
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { classifyDeepLink, deepLinkPath } from '../../native/deepLinkRouting.ts';

const VALIDATE = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const RESET = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

test('empty / nullish paths classify as none', () => {
    assert.deepEqual(classifyDeepLink(''), { kind: 'none' });
    assert.deepEqual(classifyDeepLink('/'), { kind: 'none' });
    assert.deepEqual(classifyDeepLink(null), { kind: 'none' });
    assert.deepEqual(classifyDeepLink(undefined), { kind: 'none' });
});

test('a single static segment routes locally by keyword', () => {
    assert.deepEqual(classifyDeepLink('login'), { kind: 'keyword', keyword: 'login' });
    assert.deepEqual(classifyDeepLink('/home'), { kind: 'keyword', keyword: 'home' });
});

test('validate and reset by token', () => {
    assert.deepEqual(classifyDeepLink(`/validate/${VALIDATE}`), {
        kind: 'auth',
        keyword: 'validate',
        routeParams: { token: VALIDATE },
    });
    assert.deepEqual(classifyDeepLink(`/reset/${RESET}`), {
        kind: 'auth',
        keyword: 'reset-password',
        routeParams: { token: RESET },
    });
    assert.equal('user_id' in classifyDeepLink(`/validate/${VALIDATE}`).routeParams, false);
    assert.equal('user_id' in classifyDeepLink(`/reset/${RESET}`).routeParams, false);
});

test('the /reset-password/... alias also maps to reset-password', () => {
    assert.deepEqual(classifyDeepLink(`/reset-password/${RESET}`), {
        kind: 'auth',
        keyword: 'reset-password',
        routeParams: { token: RESET },
    });
});

test('an auth keyword without a token is not treated as auth', () => {
    assert.deepEqual(classifyDeepLink('/validate'), { kind: 'keyword', keyword: 'validate' });
    assert.deepEqual(classifyDeepLink('/reset/7'), { kind: 'resolve', path: '/reset/7' });
    assert.deepEqual(classifyDeepLink(`/validate/42/${VALIDATE}`), {
        kind: 'resolve',
        path: `/validate/42/${VALIDATE}`,
    });
});

test('auth classification does not claim arbitrary CMS parameterized routes', () => {
    assert.deepEqual(classifyDeepLink('/team/5'), { kind: 'resolve', path: '/team/5' });
    assert.deepEqual(classifyDeepLink('/validate-extra/1/2'), {
        kind: 'resolve',
        path: '/validate-extra/1/2',
    });
    assert.deepEqual(classifyDeepLink('/resetting/1/2'), {
        kind: 'resolve',
        path: '/resetting/1/2',
    });
});

test('parameterized / nested non-auth paths defer to the DB-driven resolver', () => {
    assert.deepEqual(classifyDeepLink('/team/5'), { kind: 'resolve', path: '/team/5' });
    assert.deepEqual(classifyDeepLink('help/getting-started'), {
        kind: 'resolve',
        path: '/help/getting-started',
    });
});

test("a link with the app's own scheme keeps its first part", () => {
    const planOf = (link) => classifyDeepLink(deepLinkPath(link));
    const validatePlan = { kind: 'auth', keyword: 'validate', routeParams: { token: VALIDATE } };

    assert.deepEqual(planOf({ scheme: 'tpfwb', hostname: 'validate', path: VALIDATE }), validatePlan);
    assert.deepEqual(planOf({ scheme: 'tpfwb', hostname: 'reset', path: RESET }), {
        kind: 'auth',
        keyword: 'reset-password',
        routeParams: { token: RESET },
    });
    assert.deepEqual(planOf({ scheme: 'tpfwb', hostname: 'home', path: null }), { kind: 'keyword', keyword: 'home' });
    assert.deepEqual(planOf({ scheme: 'tpfwb', hostname: 'team', path: '123' }), { kind: 'resolve', path: '/team/123' });
    // A study's own scheme may start with the letters of Expo's.
    assert.deepEqual(planOf({ scheme: 'experiment', hostname: 'validate', path: VALIDATE }), validatePlan);
});

test('web, plain and development links are unchanged', () => {
    assert.equal(deepLinkPath({ scheme: 'https', hostname: 'app.example.com', path: 'messages' }), 'messages');
    assert.equal(deepLinkPath({ scheme: null, hostname: null, path: '/diary' }), '/diary');
    assert.equal(deepLinkPath({ scheme: 'exp', hostname: '127.0.0.1', path: 'home' }), 'home');
    assert.equal(deepLinkPath({ scheme: 'exp+tpfwb', hostname: '127.0.0.1', path: 'home' }), 'home');
    assert.equal(deepLinkPath({ scheme: 'tpfwb', hostname: 'expo-development-client', path: null }), null);
});

test('leading and duplicate slashes are tolerated', () => {
    assert.deepEqual(classifyDeepLink('///team//5'), { kind: 'resolve', path: '/team/5' });
});
