/*
 * Dunceious
 * Copyright (C) 2026 João Victor Daijo and Murilo Cassiano
 *
 * This file is part of Dunceious.
 *
 * Dunceious is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * Dunceious is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with Dunceious.  If not, see <https://www.gnu.org/licenses/>.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const acceptedAt = '2026-10-09T12:00:00.000Z';
let pref: typeof import('../alignConsentPref');
let values: Map<string, string>;

async function loadConsent() {
  vi.resetModules();
  return import('../alignConsentPref');
}

beforeEach(async () => {
  pref = await loadConsent();
  values = new Map();
  vi.stubGlobal('window', { localStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  } });
});
afterEach(() => vi.unstubAllGlobals());

describe('alignment consent (this page load only)', () => {
  it('starts without consent', () => {
    expect(pref.readAlignConsent()).toBeNull();
  });
  it('remembers an agreement for the rest of the page load and clears it on revoke', () => {
    pref.writeAlignConsent(new Date(acceptedAt));
    expect(pref.readAlignConsent()).toEqual({ acceptedAt });
    pref.clearAlignConsent();
    expect(pref.readAlignConsent()).toBeNull();
  });
  it('never persists the agreement, so a refresh or reopened page asks again', async () => {
    pref.writeAlignConsent(new Date(acceptedAt));
    expect(values.size).toBe(0);
    const nextPageLoad = await loadConsent();
    expect(nextPageLoad.readAlignConsent()).toBeNull();
  });
});
