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
import { readDetails, writeDetails } from '@/src/domain/bio/details';
import type { BioFeature, SeqRecord } from '@/src/domain/bio/types';
import { exportToGenBank } from '../serialize';
import { parseGenBank } from '../index';
import { parseGFF3 } from '../../formats/gff3';

const feature = (metadata: Record<string, string> = {}): BioFeature => ({ type: 'CDS', name: 'primer F3', start: 0, end: 4, strand: 1, metadata });
const record = (extra: Partial<SeqRecord> = {}): SeqRecord => ({ id: 'local', name: 'local', sequence: 'ACGT', features: [], ...extra });
const source = (metadata: Record<string, string>): BioFeature => ({ ...feature(metadata), type: 'source', name: 'source' });
const annotations = (text: string) => parseGenBank(text).records[0].features.filter(f => f.type !== 'source');

describe('GenBank format contract', () => {
  it('writes exact syntax for numeric qualifiers, flags and escaped quotes', () => {
    const { text } = exportToGenBank([record({ features: [feature({ codon_start: '2', transl_table: '11', pseudo: '', note: 'isolate "A" from camel' })] })]);
    expect(text).toContain('/codon_start=2\n');
    expect(text).toContain('/transl_table=11\n');
    expect(text).toContain('/pseudo\n');
    expect(text).toContain('/note="isolate ""A"" from camel"');
  });

  it('wraps a 200-character note at word boundaries and preserves its value', () => {
    const note = 'camel isolate alpha '.repeat(10).trim() + '.';
    expect(note).toHaveLength(200);
    const { text } = exportToGenBank([record({ features: [feature({ note })] })]);
    const qualifierLines = text.split('\n').filter(line => line.startsWith(' '.repeat(21)));
    // The note spans four lines at word boundaries, plus one /mol_type and one /standard_name.
    expect(qualifierLines).toHaveLength(6);
    expect(qualifierLines.every(line => line.length <= 79)).toBe(true);
    expect(annotations(text)[0].metadata?.note).toBe(note);
  });

  it('keeps an overlong text token unbroken and wraps translation without introducing spaces', () => {
    const note = 'A'.repeat(120);
    const translation = 'M'.repeat(200);
    const { text } = exportToGenBank([record({ features: [feature({ note, translation })] })]);
    expect(text).toContain(note);
    expect(annotations(text)[0].metadata).toMatchObject({ note, translation });
    const translationStarts = text.split('\n').filter(line => line.trim().startsWith('/translation'));
    // The fixture has one CDS with one /translation value.
    expect(translationStarts).toHaveLength(1);
    expect(translationStarts.every(line => line.length <= 79)).toBe(true);
    const translationBlock = text.match(/^ {21}\/translation=.*(?:\n {21}[^/\n][^\n]*)*/m)?.[0];
    const indent = ' '.repeat(21);
    // GenBank 274.0 §3.4.12 (docs/standards/formats.md) allows columns 22–80.
    // The 79-column export limit above leaves 58 per line: 44 after the 14-character
    // opening, then 58 twice, leaving 40 residues and the closing quote.
    expect(translationBlock).toBe([
      indent + '/translation="' + 'M'.repeat(44),
      indent + 'M'.repeat(58),
      indent + 'M'.repeat(58),
      indent + 'M'.repeat(40) + '"',
    ].join('\n'));
  });

  it('drops non-INSDC metadata, counts each key, and silently omits internal keys', () => {
    const { text, report } = exportToGenBank([record({ features: [feature({ phase: '0', score: '5', ID: 'x', _internal: 'hidden' })] })]);
    expect(text).not.toMatch(/\/(phase|score|ID|_internal)=/);
    expect(report.droppedAttributes).toBe(3);
  });

  it('keeps GenPept qualifiers and omits mol_type for proteins', () => {
    const { text } = exportToGenBank([record({ moleculeType: 'protein', features: [source({ organism: 'virus', mol_type: 'protein' }), feature({ calculated_mol_wt: '12345', region_name: 'domain', site_type: 'active', coded_by: 'X:1..12' })] })]);
    expect(text).toContain('/calculated_mol_wt=12345');
    expect(text).toContain('/region_name="domain"');
    expect(text).toContain('/site_type="active"');
    expect(text).toContain('/coded_by="X:1..12"');
    expect(text).not.toContain('/mol_type');
  });

  it.each(['import', 'edit'])('round-trips the GenPept source location from Details after %s', mode => {
    const input = `LOCUS       PROT 9 aa linear
FEATURES             Location/Qualifiers
     source          1..9
                     /organism="Escherichia coli"
ORIGIN
        1 makafavle
//
`;
    const withLocation = input.replace('ORIGIN', '                     /geo_loc_name="USA: California"\nORIGIN');
    const imported = parseGenBank(mode === 'import' ? withLocation : input).records[0];
    const recordWithLocation = mode === 'import' ? imported : writeDetails(imported, { location: 'USA: California' });
    expect(readDetails(recordWithLocation).location).toBe('USA: California');

    const { text } = exportToGenBank([recordWithLocation]);
    expect(text).toContain('/geo_loc_name="USA: California"');
    const reopened = parseGenBank(text);
    expect(reopened.findings).toEqual([]);
    expect(readDetails(reopened.records[0]).location).toBe('USA: California');
  });

  it.each(['dna', 'rna'] as const)('adds required source information for unannotated %s', moleculeType => {
    const { text, report } = exportToGenBank([record({ moleculeType })]);
    expect(text).toContain('     source          1..4');
    expect(text).toContain(`/mol_type="unassigned ${moleculeType.toUpperCase()}"`);
    expect(text).toContain('SOURCE      .');
    expect(text).toContain('  ORGANISM  .');
    expect(report.missingOrganism).toBe(1);
  });

  it('omits invalid edited details and preserves unchanged submitter values', () => {
    const invalid = record({ fileDetails: { collectionDate: '2014' }, features: [source({ collection_date: 'March 2014' })] });
    const unchanged = record({ id: 'file', fileDetails: { collectionDate: '21-Mar-2014T10:30Z', location: 'USSR' }, features: [source({ collection_date: '21-Mar-2014T10:30Z', country: 'USSR' })] });
    const { text, report } = exportToGenBank([invalid, unchanged]);
    expect(text).not.toContain('March 2014');
    expect(text).toContain('/collection_date="21-Mar-2014T10:30Z"');
    expect(text).toContain('/country="USSR"');
    expect(report.invalidDetailsOmitted.collectionDate).toBe(1);
    expect(report.writtenDetails.collectionDate).toBe(1);
    expect(report.writtenDetails.location).toBe(1);
  });

  it('writes accession and version independently and never exports display labels', () => {
    const { text } = exportToGenBank([record({ accession: 'U49845', version: 'U49845.2', label: 'private display label' }), record({ id: 'other' })]);
    expect(text).toContain('ACCESSION   U49845\nVERSION     U49845.2');
    expect(text).toContain('ACCESSION   .\nKEYWORDS');
    expect(text.match(/^VERSION/gm)).toHaveLength(1);
    expect(text).not.toContain('private display label');
  });

  it('does not derive a database accession from LOCUS', () => {
    const [parsed] = parseGenBank('LOCUS       local 4 bp DNA\nORIGIN\n        1 acgt\n//').records;
    expect(parsed.accession).toBeUndefined();
    expect(parsed.version).toBeUndefined();
    expect(exportToGenBank([parsed]).text).toContain('ACCESSION   .');
  });

  it('preserves custom names through the valid standard_name qualifier', () => {
    const { text } = exportToGenBank([record({ features: [feature()] })]);
    expect(text).toContain('/standard_name="primer F3"');
    expect(text).not.toContain('/label=');
    expect(annotations(text)[0].name).toBe('primer F3');
  });

  it('round-trips an origin-crossing circular feature with its segments', () => {
    const f: BioFeature = { type: 'gene', name: 'wrap', start: 899, end: 100, strand: 1 };
    const { text } = exportToGenBank([record({ sequence: 'A'.repeat(1000), isCircular: true, features: [f] })]);
    expect(text).toContain('join(900..1000,1..100)');
    expect(annotations(text)[0].segments).toEqual([{ start: 899, end: 1000 }, { start: 0, end: 100 }]);
  });

  it('round-trips a quoted multi-line note to the exact joined value', () => {
    const [r] = parseGenBank(`LOCUS       X 4 bp DNA
FEATURES             Location/Qualifiers
     CDS             1..4
                     /note="isolate ""A"" from camel
                     sampled in Saudi Arabia
                     near a farm"
ORIGIN
        1 acgt
//`).records;
    const before = r.features[0].metadata!.note;
    expect(before).toBe('isolate "A" from camel sampled in Saudi Arabia near a farm');
    expect(annotations(exportToGenBank([r]).text)[0].metadata!.note).toBe(before);
  });
});


it('quotes organelle controlled values as in the INSDC examples', () => {
  const { text } = exportToGenBank([record({ features: [source({ organelle: 'mitochondrion:kinetoplast' })] })]);
  expect(text).toContain('/organelle="mitochondrion:kinetoplast"');
});

it('writes source first even when source is last in the workspace features', () => {
  const input = record({ features: [feature(), source({ host: 'camel' })] });
  const { text } = exportToGenBank([input]);
  const types = text.split('\n').filter(line => /^ {5}\S/.test(line)).map(line => line.trim().split(/\s+/)[0]);
  expect(types).toEqual(['source', 'CDS']);
  expect(input.features.map(f => f.type)).toEqual(['CDS', 'source']);
});


it("does not invent a standard_name for an unnamed 5'UTR", () => {
  const [input] = parseGenBank("LOCUS       local 4 bp DNA\nFEATURES             Location/Qualifiers\n     5'UTR           1..4\nORIGIN\n        1 acgt\n//").records;
  expect(exportToGenBank([input]).text).not.toContain('/standard_name');
});

it('does not synthesize nucleotide standard_name for protein features', () => {
  const { text } = exportToGenBank([record({ moleculeType: 'protein', features: [feature({ region_name: 'domain' })] })]);
  expect(text).not.toContain('/standard_name');
});

it('keeps the local accession absent through export and re-import', () => {
  expect(parseGenBank(exportToGenBank([record()]).text).records[0].accession).toBeUndefined();
});

it('continues wrapping text after an overlong URL token', () => {
  const url = 'https://' + 'x'.repeat(62);
  const note = ('intro ' + url + ' ' + 'camel isolate '.repeat(110)).slice(0, 1500).trim();
  const { text } = exportToGenBank([record({ features: [feature({ note })] })]);
  const longLines = text.split('\n').filter(line => line.startsWith(' '.repeat(21)) && line.length > 79);
  expect(longLines).toHaveLength(1);
  expect(longLines[0].trim()).toBe(url);
  expect(annotations(text)[0].metadata?.note).toBe(note);
});

it('refuses line breaks in qualifier text without altering the logical value', () => {
  const note = 'first line  \r\n  second line';
  expect(() => exportToGenBank([record({ features: [feature({ note })] })])).toThrow(/note=.*first line.*non-printable/);
});

it('counts empty quoted qualifiers as dropped attributes', () => {
  const { text, report } = exportToGenBank([record({ features: [feature({ note: '' })] })]);
  expect(text).not.toContain('/note=');
  expect(report.droppedAttributes).toBe(1);
});


it.each(['+', '-'])('uses the first transcription part phase for GenBank codon_start on %s CDS', strand => {
  const parsed = parseGFF3(`local\ts\tCDS\t1\t2\t.\t${strand}\t${strand === '+' ? 2 : 0}\tID=x\nlocal\ts\tCDS\t3\t4\t.\t${strand}\t${strand === '+' ? 0 : 2}\tID=x`);
  const { text } = exportToGenBank([record({ features: parsed.features.local })]);
  expect(text).toContain('/codon_start=3\n');
});
