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
import { parseGenBank } from '@/src/core/genbank/index';
import { buildSequenceSections, type HubFilters } from '@/src/app/logic/hubModel';
import { EXAMPLES, loadExample } from '@/src/core/__tests__/fixtures/examples';

describe('Annotation Hub aggregate — influenza-a-pr8-8segments.gb', () => {
  const records = parseGenBank(loadExample(EXAMPLES.influenzaPr8)).records;
  const filters: HubFilters = { query: '', types: new Set(), strand: 'all', sequenceQuery: '', needsAttention: false };
  const sections = () => buildSequenceSections(records, filters, { grouped: false }, 'load');

  it('renders one header per sequence and one row per annotation', () => {
    const items = sections();
    const featureRows = items.flatMap(section => section.rows);

    expect(items).toHaveLength(8);
    expect(featureRows).toHaveLength(28);
    expect(featureRows.length).toBe(records.reduce((acc, r) => acc + r.features.filter(f => f.type !== 'source').length, 0));
  });

  it('groups every feature under its own record header', () => {
    const items = sections();
    // Count and transcribe the non-source FEATURES in examples/nucleotide/influenza-a-pr8-8segments.gb.
    // INSDC FT 11.4 §3.4.1: inclusive n..m becomes [n - 1, m), using the outer bounds for joins.
    const expected = {
      NC_002016: { total: 4, rows: [['gene', 25, 1007], ['CDS', 25, 1007], ['gene', 25, 784], ['CDS', 25, 784]] },
      NC_002017: { total: 5, rows: [['gene', 32, 1733], ['CDS', 32, 1733], ['sig_peptide', 32, 83], ['mat_peptide', 83, 1064], ['mat_peptide', 1064, 1730]] },
      NC_002018: { total: 2, rows: [['gene', 20, 1385], ['CDS', 20, 1385]] },
      NC_002019: { total: 3, rows: [['gene', 45, 1542], ['CDS', 45, 1542], ['unsure', 588, 589]] },
      NC_002020: { total: 4, rows: [['gene', 26, 864], ['CDS', 26, 864], ['gene', 26, 719], ['CDS', 26, 719]] },
      NC_002021: { total: 4, rows: [['gene', 24, 2298], ['CDS', 24, 2298], ['gene', 118, 382], ['CDS', 118, 382]] },
      NC_002022: { total: 4, rows: [['gene', 24, 2175], ['CDS', 24, 2175], ['gene', 24, 784], ['CDS', 24, 784]] },
      NC_002023: { total: 2, rows: [['gene', 27, 2307], ['CDS', 27, 2307]] },
    };
    expect(Object.fromEntries(items.map(({ record, total, rows }) => [
      record.id, { total, rows: rows.map(({ type, start, end }) => [type, start, end]).sort() },
    ]))).toEqual(Object.fromEntries(Object.entries(expected).map(([id, { total, rows }]) => [
      id, { total, rows: rows.sort() },
    ])));

    for (const r of records) {
      const section = items.find(item => item.record.id === r.id);
      expect(section).toBeDefined();
      expect(section?.total).toBe(r.features.filter(f => f.type !== 'source').length);
    }
  });
});
