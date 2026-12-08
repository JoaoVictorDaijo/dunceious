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

/**
 * End-to-end tests using the real SCU49845.gb fixture (Saccharomyces cerevisiae).
 *
 * Purpose: guarantee that the full parse → align → transpose pipeline works
 * correctly on a genuine GenBank file that exercises paths not covered by the
 * minimal inline fixtures used elsewhere:
 *   - multi-line DEFINITION and /translation qualifiers
 *   - partial/fuzzy location  (<1..206)
 *   - complement() strand  (REV7 at complement(3300..4037))
 *   - feature naming via /gene vs /product qualifiers
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseGenBank } from '@/src/core/genbank/index';
import { exportToGenBank } from '@/src/core/genbank/serialize';
import { processTransposition } from '@/src/domain/bio';
import { extractCodingSequence, translateSequence } from '@/src/domain/bio/sequence';
import { degenerateToRegex } from '@/src/core/search/query';
import type { SeqRecord, BioFeature } from '@/src/domain/bio/types';

const __dirname = dirname(fileURLToPath(import.meta.url));
let SCU49845_CONTENT: string;

try {
  SCU49845_CONTENT = readFileSync(resolve(__dirname, 'fixtures/SCU49845.gb'), 'utf-8');
} catch {
  SCU49845_CONTENT = '';
}

let records: SeqRecord[];
let record: SeqRecord;

beforeAll(() => {
  records = parseGenBank(SCU49845_CONTENT).records;
  [record] = records;
});

describe('SCU49845.gb – record structure', () => {
  if (!SCU49845_CONTENT) {
    it.skip('fixture file not found', () => {
      expect(true).toBe(true);
    });
    return;
  }

  it('parses exactly one record', () => {
    expect(records).toHaveLength(1);
  });

  it('sets the locus id to SCU49845', () => {
    expect(record.id).toBe('SCU49845');
  });

  it('captures the multi-line DEFINITION', () => {
    expect(record.definition).toContain('Saccharomyces cerevisiae');
    expect(record.definition).toContain('TCP1-beta');
    expect(record.definition).toContain('AXL2');
    expect(record.definition).toContain('REV7');
  });

  it('parses the full 5028 bp sequence', () => {
    expect(record.sequence).toHaveLength(5028);
  });

  it('uppercases the sequence', () => {
    expect(record.sequence).toBe(record.sequence.toUpperCase());
  });

  it('sets isCircular to false (PLN/linear record)', () => {
    expect(record.isCircular).toBe(false);
  });

  it('parses all 6 features (source, TCP1-beta CDS, AXL2 gene+CDS, REV7 gene+CDS)', () => {
    expect(record.features).toHaveLength(6);
  });
});

describe('SCU49845.gb – feature coordinates', () => {
  it('TCP1-beta CDS: partial location <1..206 → 0-based [0, 206)', () => {
    const cds = record.features.find(f => f.name === 'TCP1-beta');
    expect(cds).toBeDefined();
    expect(cds!.type).toBe('CDS');
    expect(cds!.start).toBe(0);
    expect(cds!.end).toBe(206);
    expect(cds!.strand).toBe(1);
  });

  it.each([
    ['source feature spans the whole record [0, 5028)', {
      find: (f: BioFeature) => f.type === 'source',
      start: 0, end: 5028, strand: 1,
    }],
    ['AXL2 gene: 687..3158 → 0-based [686, 3158)', {
      find: (f: BioFeature) => f.type === 'gene' && f.name === 'AXL2',
      start: 686, end: 3158, strand: 1,
    }],
    ['AXL2 CDS: same coordinates and forward strand as the gene', {
      // /product="Axl2p" is processed after /gene="AXL2" so name ends up as 'Axl2p'
      find: (f: BioFeature) => f.type === 'CDS' && f.start === 686,
      start: 686, end: 3158, strand: 1,
    }],
    ['REV7 gene: complement(3300..4037) → strand -1, 0-based [3299, 4037)', {
      find: (f: BioFeature) => f.type === 'gene' && f.name === 'REV7',
      start: 3299, end: 4037, strand: -1,
    }],
    ['REV7 CDS: complement strand -1, same coordinates as the gene', {
      // /product="Rev7p" is processed after /gene="REV7" so name ends up as 'Rev7p'
      find: (f: BioFeature) => f.type === 'CDS' && f.start === 3299,
      start: 3299, end: 4037, strand: -1,
    }],
  ] as const)('%s', (_title, { find, start, end, strand }) => {
    const feature = record.features.find(find);
    expect(feature).toBeDefined();
    expect(feature!.start).toBe(start);
    expect(feature!.end).toBe(end);
    expect(feature!.strand).toBe(strand);
  });
});

describe('SCU49845.gb – /translation qualifiers', () => {
  it.each([
    ['TCP1-beta CDS has a translation starting with SSIYN', {
      find: (f: BioFeature) => f.name === 'TCP1-beta',
      prefix: /^SSIYN/,
    }],
    ['AXL2 CDS has a translation starting with MTQLQ (methionine start codon)', {
      find: (f: BioFeature) => f.type === 'CDS' && f.start === 686,
      prefix: /^MTQLQ/,
    }],
    ['REV7 CDS has a translation starting with MNRWV', {
      find: (f: BioFeature) => f.type === 'CDS' && f.start === 3299,
      prefix: /^MNRWV/,
    }],
  ] as const)('%s', (_title, { find, prefix }) => {
    const cds = record.features.find(find);
    expect(cds!.metadata?.translation).toBeDefined();
    expect(cds!.metadata?.translation).toMatch(prefix);
  });

  it('multi-line /translation values are joined without whitespace', () => {
    const cds = record.features.find(f => f.type === 'CDS' && f.start === 686);
    // If line-joining left spaces the translation would contain ' '
    expect(cds!.metadata?.translation).not.toMatch(/\s/);
  });
});

// ---------------------------------------------------------------------------
// Computed translation must reproduce the stored /translation — the frame-
// correctness guard. TCP1-beta is a partial 5' CDS with /codon_start=3, so
// translating from offset 0 yields the wrong frame; this fails unless the
// reading-frame phase is honored.
// ---------------------------------------------------------------------------

describe('SCU49845.gb – computed translation honours /codon_start', () => {
  it('TCP1-beta CDS is annotated with the codon_start=3 trigger', () => {
    const cds = record.features.find(f => f.name === 'TCP1-beta');
    expect(cds!.metadata?.codon_start).toBe('3');
  });

  it('recomputes every CDS from the genome to match its stored /translation', () => {
    const cdsFeatures = record.features.filter(f => f.type === 'CDS' && f?.metadata?.translation);
    expect(cdsFeatures).toHaveLength(3);
    for (const cds of cdsFeatures) {
      const { codingSeq } = extractCodingSequence(cds, record.sequence);
      const computed = translateSequence(codingSeq).replace(/_+$/, '');
      expect(computed, cds.name).toBe(cds?.metadata?.translation);
    }
  });
});

describe('SCU49845.gb – parse → processTransposition pipeline', () => {
  let transposed: SeqRecord;

  beforeAll(() => {
    // Use an identity alignment (alignedSequence = sequence, no gaps introduced)
    const aligned = { ...record, alignedSequence: record.sequence };
    [transposed] = processTransposition([aligned]);
  });

  it('processTransposition preserves the number of features', () => {
    expect(transposed.features).toHaveLength(record.features.length);
  });

  it('feature strands are preserved through the pipeline', () => {
    // Use the gene features (unambiguous names) to check strand preservation
    const rev7Gene = transposed.features.find(f => f.name === 'REV7' && f.type === 'gene');
    expect(rev7Gene!.strand).toBe(-1);

    const axl2Gene = transposed.features.find(f => f.name === 'AXL2' && f.type === 'gene');
    expect(axl2Gene!.strand).toBe(1);
  });

  it('transposed AXL2 start coordinate matches original (identity alignment has no gaps)', () => {
    const origStart = record.features.find(f => f.name === 'AXL2' && f.type === 'gene')!.start;
    const transStart = transposed.features.find(f => f.name === 'AXL2' && f.type === 'gene')!.start;
    expect(transStart).toBe(origStart);
  });

  it('every transposed feature has segments set by processTransposition', () => {
    // Counted the SCU49845 FEATURES entries (one source, two genes and three CDS).
    expect(transposed.features).toHaveLength(6);
    transposed.features.forEach(f => {
      expect(f.segments).toBeDefined();
      expect(f.segments!.length).toBeGreaterThan(0);
    });
  });
});

describe('SCU49845.gb – sequence search', () => {
  it('finds the first 10 bases of the sequence at position 0', () => {
    const first10 = record.sequence.slice(0, 10); // 'GATCCTCCAT'
    // SCU49845 ORIGIN starts with gatcctccat.
    expect(first10).toBe('GATCCTCCAT');
    const re = degenerateToRegex('GATCCTCCAT');
    re.lastIndex = 0;
    const match = re.exec(record.sequence);
    expect(match).not.toBeNull();
    expect(match!.index).toBe(0);
  });

  it('AXL2 start codon ATG is present at position 686 (0-based)', () => {
    expect(record.sequence.slice(686, 689)).toBe('ATG');
  });
});

describe('SCU49845.gb – GenBank round-trip', () => {
  it('keeps the partial CDS start uncertain after export and re-import', () => {
    const [roundTripped] = parseGenBank(exportToGenBank([record]).text).records;
    // The fixture's <1..206 CDS spans [0, 206) and the < marks its uncertain start
    // (INSDC Feature Table 11.4 §3.4.2.1, docs/standards/locations.md).
    const partial = roundTripped.features.find(f => f.type === 'CDS' && f.start === 0 && f.end === 206);
    expect(partial?.segments?.[0]?.partialStart).toBe(true);
  });

  it('preserves core record/feature data after export and re-import', () => {
    const exported = exportToGenBank([record]).text;
    const [roundTripped] = parseGenBank(exported).records;

    // Core record fields
    expect(roundTripped.id).toBe(record.id);
    expect(roundTripped.sequence).toBe(record.sequence);
    expect(roundTripped.isCircular).toBe(record.isCircular);

    // Same number of features
    expect(roundTripped.features).toHaveLength(record.features.length);

    // Feature coordinates and strands are preserved
    const featureSortKey = (f: { type: string; start: number; end: number; strand: 1 | -1 }) =>
      `${f.type}:${f.start}:${f.end}:${f.strand}`;

    const projectCoords = (record: SeqRecord) =>
      record.features
        .map(f => ({ type: f.type, start: f.start, end: f.end, strand: f.strand }))
        .sort((a, b) => featureSortKey(a).localeCompare(featureSortKey(b)));

    expect(projectCoords(roundTripped)).toEqual(projectCoords(record));

    // Translations are preserved (most complex multi-line qualifier)
    const translations = (record: SeqRecord) =>
      record.features
        .filter(f => f?.metadata?.translation)
        .map(f => f?.metadata?.translation)
        .sort();

    expect(translations(roundTripped)).toEqual(translations(record));

    // The exported DEFINITION is stamped with the Dunceious exporter marker
    expect(roundTripped.definition).toContain('Exported by Dunceious');
  });
});

describe('SCU49845.gb – export after user modifications', () => {
  it('reflects a sequence substitution in the exported ORIGIN section', () => {
    const TEN_T_SEQUENCE = 'TTTTTTTTTT'; // 10 T's replacing positions [0, 10)
    const modified: SeqRecord = {
      ...record,
      sequence: TEN_T_SEQUENCE + record.sequence.slice(10),
    };
    const [result] = parseGenBank(exportToGenBank([modified]).text).records;
    expect(result.sequence.length).toBe(record.sequence.length);
    expect(result.sequence.slice(0, 10)).toBe(TEN_T_SEQUENCE);
    // Remainder is unchanged
    expect(result.sequence.slice(10)).toBe(record.sequence.slice(10));
  });

  it('reflects a user-added feature in the exported FEATURES table', () => {
    const newFeature: BioFeature = {
      type: 'misc_feature',
      name: 'user_mark',
      start: 100,
      end: 200,
      strand: 1,
      metadata: {},
    };
    const modified: SeqRecord = {
      ...record,
      features: [...record.features, newFeature],
    };
    const [result] = parseGenBank(exportToGenBank([modified]).text).records;
    expect(result.features).toHaveLength(record.features.length + 1);
    const found = result.features.find(f => f.type === 'misc_feature' && f.start === 100);
    expect(found).toBeDefined();
    expect(found!.end).toBe(200);
    expect(found!.strand).toBe(1);
  });

  it('preserves a /note qualifier on a newly added feature', () => {
    const newFeature: BioFeature = {
      type: 'regulatory',
      name: 'promoter_region',
      start: 500,
      end: 600,
      strand: 1,
      metadata: { note: 'TATA-box proximal region' },
    };
    const modified: SeqRecord = {
      ...record,
      features: [...record.features, newFeature],
    };
    const [result] = parseGenBank(exportToGenBank([modified]).text).records;
    const found = result.features.find(f => f.type === 'regulatory' && f.start === 500);
    expect(found).toBeDefined();
    expect(found!.metadata?.['note']).toBe('TATA-box proximal region');
  });

  it('reflects a modified qualifier on an existing feature', () => {
    const axl2Gene = record.features.find(f => f.type === 'gene' && f.name === 'AXL2')!;
    const modified: SeqRecord = {
      ...record,
      features: record.features.map(f =>
        f === axl2Gene
          ? { ...f, metadata: { ...f.metadata, note: 'modified by user' } }
          : f
      ),
    };
    const [result] = parseGenBank(exportToGenBank([modified]).text).records;
    const found = result.features.find(f => f.type === 'gene' && f.start === axl2Gene.start);
    expect(found).toBeDefined();
    expect(found!.metadata?.['note']).toBe('modified by user');
  });

  it('reflects isCircular toggled to true in the LOCUS line and on re-parse', () => {
    const modified: SeqRecord = { ...record, isCircular: true };
    const exported = exportToGenBank([modified]).text;
    expect(exported).toContain('circular');
    const [result] = parseGenBank(exported).records;
    expect(result.isCircular).toBe(true);
  });

  it('reflects a changed DEFINITION in the exported file', () => {
    const modified: SeqRecord = {
      ...record,
      definition: 'Custom user description.',
    };
    const [result] = parseGenBank(exportToGenBank([modified]).text).records;
    expect(result.definition).toContain('Custom user description.');
    expect(result.definition).toContain('Exported by Dunceious');
  });

  it('does not accumulate the Dunceious marker on repeated exports', () => {
    const [once] = parseGenBank(exportToGenBank([record]).text).records;
    const [twice] = parseGenBank(exportToGenBank([once]).text).records;
    const markerCount = (twice.definition ?? '').split('Exported by Dunceious').length - 1;
    expect(markerCount).toBe(1);
  });
});
