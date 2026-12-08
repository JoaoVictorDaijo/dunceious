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

import { describe, it, expect } from 'vitest';
import { getFeatureColor } from '../colors';

describe('getFeatureColor', () => {
  it('returns the mapped colour for a known feature type', () => {
    expect(getFeatureColor('CDS')).toBe('#8b5cf6');
    expect(getFeatureColor('gene')).toBe('#0ea5e9');
  });

  it('prefers a custom colour override when provided', () => {
    expect(getFeatureColor('CDS', { CDS: '#123456' })).toBe('#123456');
  });

  it('falls through to the built-in map when the override lacks the type', () => {
    expect(getFeatureColor('gene', { CDS: '#123456' })).toBe('#0ea5e9');
  });

  it('maps mat_peptide and stem_loop to distinct colours (not the fallback)', () => {
    expect(getFeatureColor('mat_peptide')).toBe('#0891b2');
    expect(getFeatureColor('stem_loop')).toBe('#a16207');
  });

  it('returns the fallback colour for an unknown feature type', () => {
    expect(getFeatureColor('totally_unknown')).toBe('#94a3b8');
  });
});
