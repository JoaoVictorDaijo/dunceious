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

// GFF3 1.26 columns 4-5: "For features that cross the origin of a circular feature (e.g. most
// bacterial genomes, plasmids, and some viral genomes), the requirement for start to be less than
// or equal to end is satisfied by making end = the position of the end + the length of the
// landmark feature." Expected bases are read from the record by hand (#332).
import { expect, it } from 'vitest';
import { extractCodingSequence } from '@/src/domain/bio/sequence';
import type { SeqRecord } from '@/src/domain/bio/types';
import { handleBioMessage } from '@/src/workers/handlers/bio';
import { applyAnnotations } from '../bioResponse';

const record = (isCircular: boolean, sequence = 'AAACTAACCATG'): SeqRecord => ({ id: 'x', name: 'x', sequence, features: [], isCircular });

function attach(target: SeqRecord, rows: string[]) {
  const response = handleBioMessage({ type: 'PARSE_ANNOTATIONS', filename: 'x.gff3', content: ['##gff-version 3', ...rows].join('\n') });
  if (response.type !== 'ANNOTATIONS_SUCCESS') throw new Error(JSON.stringify(response));
  return applyAnnotations([target], response.annotations, response.details, response.idMap, response.gffNotices, response.gffLandmarks);
}

const codingSequence = (target: SeqRecord) => extractCodingSequence(target.features[0], target.sequence, { isCircular: target.isCircular }).codingSeq;

it('reads an extended row as crossing the origin when only ##sequence-region names the landmark', () => {
  const result = attach(record(true), ['##sequence-region x 1 12', 'x\t.\tCDS\t10\t15\t.\t+\t0\tID=c']);
  expect(result.refusal).toBeUndefined();
  const [feature] = result.next[0].features;
  expect(feature).toMatchObject({ start: 9, end: 3, operator: 'join', segments: [{ start: 9, end: 12 }, { start: 0, end: 3 }] });
  expect(feature.metadata).toMatchObject({ codon_start: '1', _gffPhases: '["0","0"]' });
  expect(codingSequence(result.next[0])).toBe('ATGAAA');
  expect(result.warnings).toEqual([
    'x: c ends past base 12 and was read as crossing the origin of the circular sequence (GFF3 1.26 columns 4-5). The GFF3 file does not declare landmark x circular.',
  ]);
});

it('reads an extended row on a file with no landmark length, using the circular record', () => {
  const result = attach(record(true), ['x\t.\tCDS\t10\t15\t.\t+\t0\tID=c']);
  expect(codingSequence(result.next[0])).toBe('ATGAAA');
});

it('keeps strand, phase and the open bound of a minus-strand extended row', () => {
  // 10..12 + 1..3 is ATGAAA, read on the minus strand as TTTCAT; phase 1 skips its first base.
  const row = 'x\t.\tCDS\t10\t15\t.\t-\t1\tID=m;partial=true;start_range=.,10';
  const result = attach(record(true), ['##sequence-region x 1 12', row]);
  const [feature] = result.next[0].features;
  expect(feature).toMatchObject({ strand: -1, segments: [{ start: 9, end: 12, partialStart: true }, { start: 0, end: 3 }] });
  expect(feature.metadata?.codon_start).toBe('2');
  expect(codingSequence(result.next[0])).toBe('TTCAT');
  const declared = attach(record(true), ['##sequence-region x 1 12', 'x\t.\tregion\t1\t12\t.\t+\t.\tID=x;Is_circular=true', row]);
  expect(feature).toEqual(declared.next[0].features.find(f => f.metadata?.ID === 'm'));
});

it('splits each extended row of a multi-row feature and keeps the in-bounds rows', () => {
  const result = attach(record(true), ['##sequence-region x 1 12', 'x\t.\tCDS\t2\t4\t.\t+\t0\tID=j', 'x\t.\tCDS\t10\t13\t.\t+\t0\tID=j']);
  expect(result.next[0].features[0].segments).toEqual([{ start: 1, end: 4 }, { start: 9, end: 12 }, { start: 0, end: 1 }]);
  expect(codingSequence(result.next[0])).toBe('AACATGA');
});

it('refuses an extended row when ##sequence-region gives another length than the record', () => {
  const result = attach(record(true), ['##sequence-region x 1 14', 'x\t.\tCDS\t10\t15\t.\t+\t0\tID=c']);
  expect(result.refusal).toBe('GFF3 landmark x is 14 bases long, but sequence x has 12, so rows ending past base 12 cannot be read as origin crossings: c.');
  expect(result.totalAdded).toBe(0);
});

it('refuses an extended row that covers more than one turn of the origin', () => {
  const result = attach(record(true), ['x\t.\tgene\t2\t20\t.\t+\t.\tID=g']);
  expect(result.refusal).toBe('GFF3 landmark x: g has a row 2..20 that is not one crossing of the 12-base origin.');
});

it('leaves a circular record unchanged when no row passes its end', () => {
  const result = attach(record(true), ['##sequence-region x 1 12', 'x\t.\tCDS\t4\t9\t.\t+\t0\tID=c']);
  expect(result.warnings).toEqual([]);
  expect(result.next[0].features[0]).toMatchObject({ start: 3, end: 9 });
});

it('takes Is_circular=true on a whole-length landmark row of any type as the declaration', () => {
  const rows = ['##sequence-region x 1 12', 'x\tEnsembl\tchromosome\t1\t12\t.\t.\t.\tID=chromosome:x;Is_circular=true', 'x\t.\tCDS\t10\t15\t.\t+\t0\tID=c'];
  expect(attach(record(false), rows).refusal).toBe('GFF3 landmark x declares Is_circular=true, but sequence x is linear.');
  const circular = attach(record(true), rows);
  expect(circular.refusal).toBeUndefined();
  expect(circular.warnings).toEqual([]);
  const cds = circular.next[0].features.find(feature => feature.metadata?.ID === 'c')!;
  expect(extractCodingSequence(cds, circular.next[0].sequence, { isCircular: true }).codingSeq).toBe('ATGAAA');
});

it.each([false, true])('refuses a circular declaration whose length differs from the record (circular record: %s)', isCircular => {
  const result = attach(record(isCircular, 'AAACTAACCATGCC'), [
    'x\t.\tregion\t1\t12\t.\t+\t.\tID=x;Is_circular=true',
    'x\t.\tCDS\t1\t3\t.\t+\t0\tID=j', 'x\t.\tCDS\t7\t9\t.\t+\t0\tID=j',
  ]);
  expect(result.refusal).toBe('GFF3 landmark x declares Is_circular=true for 12 bases, but sequence x has 14.');
  expect(result.warnings).toEqual([]);
});
