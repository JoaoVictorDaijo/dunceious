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
import { parseHeader } from '../headerParser';

describe('parseHeader – LOCUS line', () => {
  it('extracts the locus id', () => {
    const lines = ['LOCUS       TEST001   30 bp    DNA'];
    const h = parseHeader(lines);
    expect(h.id).toBe('TEST001');
  });

  it.each([
    ['detects circular flag', ['LOCUS       CIRC001   30 bp    DNA    circular'], true],
    ['detects linear (no circular keyword)', ['LOCUS       LIN001    30 bp    DNA'], false],
    ['is case-insensitive for circular detection', ['LOCUS       X   10 bp    DNA   CIRCULAR'], true],
  ])('%s', (_label, lines, expected) => {
    expect(parseHeader(lines).isCircular).toBe(expected);
  });

  it.each([
    ['LOCUS       X                         10 bp ss-mRNA    circular PLN 01-JAN-2000', 'rna', true],
    ['LOCUS X 10 bp circular', 'dna', true],
    ['LOCUS X 10 aa linear', 'protein', false],
  ])('classifies the declared molecule and topology fields in %s', (locus, moleculeType, isCircular) => {
    expect(parseHeader([locus])).toMatchObject({ moleculeType, isCircular });
  });

  it('defaults id to "Unknown" when no LOCUS line', () => {
    expect(parseHeader([]).id).toBe('Unknown');
  });
});

describe('parseHeader – DEFINITION', () => {
  it('parses a single-line DEFINITION', () => {
    const lines = [
      'LOCUS       T1   10 bp',
      'DEFINITION  Simple test definition.',
    ];
    const h = parseHeader(lines);
    expect(h.definition).toBe('Simple test definition.');
  });

  it('joins multi-line DEFINITION with spaces', () => {
    const lines = [
      'LOCUS       T1   10 bp',
      'DEFINITION  Saccharomyces cerevisiae TCP1-beta subunit (TCP1) gene,',
      '            partial cds; and AXL2 gene.',
    ];
    const h = parseHeader(lines);
    expect(h.definition).toContain('TCP1-beta subunit');
    expect(h.definition).toContain('AXL2');
    // Must be a single string with no extra double spaces
    expect(h.definition).not.toContain('  ');
  });

  it('truncates long DEFINITION to 27 chars + "..." for name', () => {
    const longDef = 'A'.repeat(50);
    const lines = [`DEFINITION  ${longDef}`];
    const h = parseHeader(lines);
    expect(h.name).toBe('A'.repeat(27) + '...');
  });

  it('uses full DEFINITION as name when <= 30 chars', () => {
    const lines = ['DEFINITION  Short def.'];
    expect(parseHeader(lines).name).toBe('Short def.');
  });
});

describe('parseHeader – SOURCE fallback', () => {
  it('uses SOURCE as name when DEFINITION is absent', () => {
    const lines = ['LOCUS T1   10 bp', 'SOURCE      Homo sapiens'];
    const h = parseHeader(lines);
    expect(h.name).toBe('Homo sapiens');
  });

  describe('parseHeader – accession', () => {
    it('parses ACCESSION from header', () => {
      const lines = ['LOCUS       T1   10 bp', 'ACCESSION   AB000123'];
      expect(parseHeader(lines).accession).toBe('AB000123');
    });

    it('falls back to VERSION when ACCESSION is absent', () => {
      const lines = ['LOCUS       T1   10 bp', 'VERSION     NM_123456.1  GI:11111'];
      expect(parseHeader(lines).accession).toBe('NM_123456');
      expect(parseHeader(lines).version).toBe('NM_123456.1');
    });
  });

  it('does not overwrite DEFINITION-derived name with SOURCE', () => {
    const lines = [
      'DEFINITION  My definition.',
      'SOURCE      Homo sapiens',
    ];
    const h = parseHeader(lines);
    expect(h.name).toBe('My definition.');
  });
});

describe('parseHeader – moleculeType', () => {
  it.each([
    ['defaults to "dna" for a standard bp LOCUS line', ['LOCUS       TEST001   30 bp    DNA'], 'dna'],
    ['detects protein records when unit is "aa"', ['LOCUS       PROT001  150 aa            linear   UNK 01-JAN-2024'], 'protein'],
    ['detects RNA records with an "mRNA" declaration', ['LOCUS       SEQ001    50 bp    mRNA'], 'rna'],
    ['detects RNA records with an "rRNA" declaration', ['LOCUS       SEQ002    50 bp    rRNA'], 'rna'],
    ['defaults to "dna" when no LOCUS line is present', [], 'dna'],
  ])('%s', (_label, lines, expected) => {
    expect(parseHeader(lines).moleculeType).toBe(expected);
  });
});


it('keeps ACCESSION and VERSION distinct regardless of header order', () => {
  for (const lines of [
    ['ACCESSION   U49845', 'VERSION     U49845.2'],
    ['VERSION     U49845.2', 'ACCESSION   U49845'],
  ]) {
    expect(parseHeader(lines)).toMatchObject({ accession: 'U49845', version: 'U49845.2' });
  }
});
