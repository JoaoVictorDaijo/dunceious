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

import { featureFocusTarget } from '../focusTarget';
import { featureSequenceViews } from '../viewModel';
import { describe, it, expect, vi } from 'vitest';
import {
  saveEditedFeature,
  removeFeature,
  toggleRecordVisibility,
  newFeatureFromSelection,
  annotationCoords,
} from '../featureManager';
import { computeRecordLayouts } from '@/src/app/viewer/layout';
import type { SeqRecord, BioFeature } from '@/src/domain/bio/types';

import { parseGFF3, exportToGff3 } from '@/src/core/formats/gff3';
import { exportToGenBank } from '@/src/core/genbank/serialize';
import { parseGenBank } from '@/src/core/genbank';
import { extractCodingSequence } from '@/src/domain/bio/sequence';
import { parseProject, serializeProject } from '../projectFile';
import { metadataFromRows, qualifierRows } from '../qualifiers';

const feat = (o: Partial<BioFeature> & { name: string }): BioFeature => ({
  type: 'misc_feature', start: 0, end: 5, strand: 1, ...o,
});
const rec = (o: Partial<SeqRecord> & { id: string }): SeqRecord => ({
  name: o.id, sequence: '', features: [], ...o,
});

describe('saveEditedFeature', () => {
  const originalRecords = () => [rec({ id: 'r1', features: [feat({ name: 'a' })] })];

  it.each([
    [-1, 'b', ['a', 'b']],
    [0, 'z', ['z']],
  ] as const)('saves at index %i', (index, name, expected) => {
    expect(saveEditedFeature(originalRecords(), 'r1', index, feat({ name }))[0].features.map(f => f.name)).toEqual(expected);
  });

  it('leaves non-matching records untouched (same reference)', () => {
    const recs = [rec({ id: 'r1', features: [] }), rec({ id: 'r2', features: [] })];
    expect(saveEditedFeature(recs, 'r1', -1, feat({ name: 'x' }))[1]).toBe(recs[1]);
  });
});

describe('removeFeature', () => {
  it('splices the feature and reports its name', () => {
    const recs = [rec({ id: 'r1', features: [feat({ name: 'a' }), feat({ name: 'b' })] })];
    const { next, removedName } = removeFeature(recs, 'r1', 0);
    expect(next[0].features.map(f => f.name)).toEqual(['b']);
    expect(removedName).toBe('a');
  });
  it('reports undefined for an out-of-range index (no throw)', () => {
    const recs = [rec({ id: 'r1', features: [feat({ name: 'a' })] })];
    const { next, removedName } = removeFeature(recs, 'r1', 9);
    expect(next[0].features.map(f => f.name)).toEqual(['a']);
    expect(removedName).toBeUndefined();
  });
  it('refuses to remove the source feature', () => {
    const source = feat({ name: 'source', type: 'source' });
    const recs = [rec({ id: 'r1', sequence: 'AAAAA', features: [source] })];
    const { next, removedName } = removeFeature(recs, 'r1', 0);
    expect(next[0].features).toEqual([source]);
    expect(removedName).toBeUndefined();
  });
});

describe('toggleRecordVisibility', () => {
  it.each([{ id: 'r1', visible: true }, { id: 'r1' }])('hides a shown record (%j)', input => {
    expect(toggleRecordVisibility([rec(input)], 'r1')[0].visible).toBe(false);
  });
  it('shows an explicitly hidden record', () => {
    expect(toggleRecordVisibility([rec({ id: 'r1', visible: false })], 'r1')[0].visible).toBe(true);
  });
});

describe('newFeatureFromSelection', () => {
  const shortRecord = () => [rec({ id: 'r1', sequence: 'ACGT' })];
  it.each<{ label: string; args: Parameters<typeof newFeatureFromSelection>; expected: ReturnType<typeof newFeatureFromSelection> }>([
    { label: 'no records', args: [[], { recordIds: ['r1'], start: 0, end: 2 }], expected: null },
    { label: 'no selection', args: [shortRecord(), null], expected: { targetRecordId: 'r1', start: 0, end: 100 } },
    { label: 'reversed aligned selection', args: [
      [rec({ id: 'r1', sequence: 'ACGTAC', alignedSequence: 'A-CG-TAC' })], { recordIds: ['r1'], start: 5, end: 2 },
    ], expected: { targetRecordId: 'r1', start: 1, end: 3 } },
    { label: 'missing named record', args: [shortRecord(), { recordIds: ['ghost'], start: 0, end: 2 }],
      expected: { targetRecordId: 'ghost', start: 0, end: 100 } },
    { label: 'unnamed record', args: [shortRecord(), { recordIds: [''], start: 0, end: 2 }],
      expected: { targetRecordId: 'r1', start: 0, end: 2 } },
  ])('seeds a new feature for $label', ({ args, expected }) => {
    expect(newFeatureFromSelection(...args)).toEqual(expected);
  });
});

describe('annotationCoords', () => {
  it.each<{ label: string; args: Parameters<typeof annotationCoords>; expected: ReturnType<typeof annotationCoords> }>([
    { label: 'missing record', args: [undefined, 3, 6], expected: { start: 3, end: 6, segments: undefined } },
    { label: 'aligned interval', args: [
      rec({ id: 'r1', sequence: 'ACGT', alignedSequence: 'A-CG-T' }), 2, 5, [{ start: 4, end: 6 }],
    ], expected: { start: 1, end: 3, segments: [{ start: 3, end: 4 }] } },
    { label: 'out-of-order aligned intervals', args: [
      rec({ id: 'r1', sequence: 'ACGTAC', alignedSequence: 'A-CG-TAC' }), 0, 8, [{ start: 4, end: 6 }, { start: 0, end: 2 }],
    ], expected: { start: 0, end: 6, segments: [{ start: 0, end: 1 }, { start: 3, end: 4 }] } },
  ])('maps source coordinates for $label', ({ args, expected }) => {
    expect(annotationCoords(...args)).toEqual(expected);
  });
});

it('marks inserted and edited annotations as edited', () => {
  const input = [rec({ id: 'r1', features: [feat({ name: 'a' })] })];
  expect(saveEditedFeature(input, 'r1', -1, feat({ name: 'b' }))[0].annotationsEdited).toBe(true);
  expect(saveEditedFeature(input, 'r1', 0, feat({ name: 'edited' }))[0].annotationsEdited).toBe(true);
});

it('marks new annotations added and keeps that provenance through later edits', () => {
  const original = feat({ name: 'file' });
  const input = [rec({ id: 'r1', features: [original] })];
  const added = saveEditedFeature(input, 'r1', -1, feat({ name: 'new' }));
  expect(added[0].features[1].hubEdit).toBe('added');
  const edited = saveEditedFeature(added, 'r1', 1, feat({ name: 'changed' }));
  expect(edited[0].features[1].hubEdit).toBe('added');
  expect(saveEditedFeature(input, 'r1', 0, feat({ name: 'edit file' }))[0].features[0].hubEdit).toBe('edited');
  expect(original.hubEdit).toBeUndefined();
});

it('synchronizes the envelope after extending an edited segment', () => {
  const original = feat({ name: 'joined', start: 100, end: 200,
    segments: [{ start: 100, end: 130 }, { start: 180, end: 200 }] });
  const edited = { ...original, segments: [{ start: 100, end: 130 }, { start: 180, end: 900 }] };
  const records = [rec({ id: 'r1', sequence: 'A'.repeat(1000), features: [original] })];
  const saved = saveEditedFeature(records, 'r1', 0, edited)[0].features[0];
  expect(saved).toMatchObject({ start: 100, end: 900, segments: edited.segments, hubEdit: 'edited' });
  expect(original.end).toBe(200);
});

it('synchronizes an edited circular join without flattening its wrap', () => {
  const feature = feat({ name: 'origin', start: 80, end: 20,
    segments: [{ start: 80, end: 100 }, { start: 0, end: 20 }] });
  const records = [rec({ id: 'r1', sequence: 'A'.repeat(100), isCircular: true, features: [feature] })];
  const edited = { ...feature, segments: [{ start: 70, end: 100 }, { start: 0, end: 30 }] };
  expect(saveEditedFeature(records, 'r1', 0, edited)[0].features[0]).toMatchObject({ start: 70, end: 30 });
});
const importedPhaseFeature = () => parseGFF3('r1\ts\tCDS\t1\t10\t.\t+\t1\tID=c').features.r1[0];

it('does not revive an imported phase after deleting codon_start in the editor', () => {
  const feature = importedPhaseFeature();
  const input = [rec({ id: 'r1', sequence: 'AATGAAACCC', features: [feature] })];
  const metadata = metadataFromRows(feature.metadata, qualifierRows(feature.metadata).filter(row => row.key !== 'codon_start'));
  const saved = saveEditedFeature(input, 'r1', 0, { ...feature, metadata });
  const cds = saved[0].features[0];
  expect(extractCodingSequence(cds, saved[0].sequence).codingSeq).toBe('AATGAAACCC');
  const gb = parseGenBank(exportToGenBank(saved).text).records[0];
  const gbCds = gb.features.find(f => f.type === 'CDS')!;
  expect(extractCodingSequence(gbCds, gb.sequence).codingSeq).toBe('AATGAAACCC');
  expect(exportToGff3(saved).text.split('\n').find(line => line.split('\t')[2] === 'CDS')?.split('\t')[7]).toBe('0');
  expect(cds.metadata).not.toHaveProperty('_gffPhases');
  expect(cds.metadata).not.toHaveProperty('phase');
  expect(feature.metadata?.phase).toBe('1');
});

it.each(['start', 'end', 'strand', 'segments'] as const)('invalidates imported phase caches after editing %s', key => {
  const feature = importedPhaseFeature();
  const patch: Partial<BioFeature> = key === 'segments' ? { segments: [{ start: 1, end: 10 }] }
    : key === 'strand' ? { strand: -1 } : { [key]: key === 'start' ? 1 : 9 };
  const saved = saveEditedFeature([rec({ id: 'r1', features: [feature] })], 'r1', 0, { ...feature, ...patch })[0].features[0];
  expect(saved.metadata).not.toHaveProperty('phase');
  expect(saved.metadata).not.toHaveProperty('_gffPhases');
  expect(saved.metadata).not.toHaveProperty('_gffPhaseState');
  expect(saved.metadata?.codon_start).toBe('2');
});

it('exports an imported exon turned into a CDS in the frame it translates in, not from its row phases', () => {
  const exon = feat({ type: 'exon', name: 'e', end: 10, metadata: { phase: '1', _gffPhases: '["1"]' } });
  const saved = saveEditedFeature([rec({ id: 'r1', sequence: 'ATGAAACCCT', features: [exon] })], 'r1', 0, { ...exon, type: 'CDS' });
  expect(saved[0].features[0].metadata).not.toHaveProperty('codon_start');
  expect(saved[0].features[0].metadata).not.toHaveProperty('phase');
  expect(exportToGenBank(saved).text).not.toContain('/codon_start');
  expect(exportToGff3(saved).text.split('\n').find(line => line.split('\t')[2] === 'CDS')?.split('\t')[7]).toBe('0');
});

describe('stored CDS product at save (spec oracle)', () => {
  const coding = (metadata: Record<string, string> = {}): BioFeature => ({ type: 'CDS', name: 'c', start: 0, end: 9, strand: 1, segments: [{ start: 0, end: 9 }], metadata });
  it('stores MK at first save and exports it from the one field', () => {
    const [r] = saveEditedFeature([rec({ id: 'r', sequence: 'ATGAAATAA' })], 'r', -1, coding());
    expect(r.features[0].metadata).toMatchObject({ translation: 'MK', _translationSource: 'computed' });
    expect(r.features[0]).not.toHaveProperty('translation');
    expect(exportToGenBank([r]).text).toContain('/translation="MK"');
    expect(exportToGff3([r]).text).toContain('translation=MK');
  });
  it('removes an internal-stop product after moving, warning at codon 2', () => {
    const f = coding({ translation: 'MK', _translationSource: 'imported' }); const logs: string[] = [];
    const [r] = saveEditedFeature([rec({ id: 'r', sequence: 'ATGAAATAAATGTGATAA', features: [f] })], 'r', 0,
      { ...f, start: 9, end: 18, segments: [{ start: 9, end: 18 }] }, m => logs.push(m));
    expect(r.features[0].metadata?.translation).toBeUndefined();
    expect(r.features[0].metadata?._translationSource).toBe('removed');
    expect(logs).toHaveLength(1); expect(logs[0]).toContain('codon 2');
    expect(exportToGenBank([r]).text).not.toContain('/translation=');
    expect(exportToGenBank([r]).report.translationWarnings).toHaveLength(1);
    expect(exportToGff3([r]).report.translationWarnings[0]).toContain('codon 2');
  });
  it.each(['.', '?'])('known biological orientation invalidates %s even with numeric +1 unchanged', _gffStrand => {
    const f = coding({ translation: 'MV', _translationSource: 'imported', _gffStrand });
    const r = rec({ id: 'r', sequence: 'ATGAAATAA', features: [f] });
    expect(saveEditedFeature([r], 'r', 0, { ...f, name: 'rename' })[0].features[0].metadata?.translation).toBe('MV');
    const metadata = { ...f.metadata }; delete metadata._gffStrand;
    expect(saveEditedFeature([r], 'r', 0, { ...f, metadata })[0].features[0].metadata).toMatchObject({ translation: 'MK', _translationSource: 'computed' });
  });
  it('keeps imported protein data until invalidation and never computes nucleotide residues on protein', () => {
    const f = coding({ translation: 'QQQ', _translationSource: 'imported' });
    const r = rec({ id: 'p', moleculeType: 'protein', sequence: 'GCTAAAGCT', features: [f] });
    expect(saveEditedFeature([r], 'p', 0, { ...f, name: 'rename' })[0].features[0].metadata?.translation).toBe('QQQ');
    const [changed] = saveEditedFeature([r], 'p', 0, { ...f, end: 6, segments: [{ start: 0, end: 6 }] });
    expect(changed.features[0].metadata).toMatchObject({ _translationSource: 'removed' });
    expect(changed.features[0].metadata?.translation).toBeUndefined();
    expect(exportToGff3([changed]).text).not.toContain('translation=');
  });
});

it('recomputes an effective frame and regenerates multipart GFF3 phases', () => {
  const parsed = parseGFF3('r\tx\tCDS\t1\t5\t.\t+\t1\tID=c;translation=MP\nr\tx\tCDS\t9\t13\t.\t+\t2\tID=c;translation=MP');
  const f = parsed.features.r[0];
  const r = rec({ id: 'r', sequence: 'AATGCNNNCCTAA', features: [f] });
  const [changed] = saveEditedFeature([r], 'r', 0, { ...f, metadata: { ...f.metadata, codon_start: '3' } });
  expect(changed.features[0].metadata).toMatchObject({ translation: 'CP', _translationSource: 'computed' });
  const text = exportToGff3([changed]).text;
  expect(text.split('\n').filter(l => l.split('\t')[2] === 'CDS').map(l => l.split('\t')[7])).toEqual(['2', '0']);
});

it.each([
  ['ATGTAAGGGTAA', {}, 'codon 2'],
  ['ATGAAATAA', { transl_table: '99' }, 'not an NCBI genetic code'],
  ['ATGAAATAA', { transl_except: '(pos:4..6,aa:Sec)' }, "can't be applied yet"],
] as const)('denies invalid new CDS products for %s with %j', (sequence, metadata, reason) => {
  const logs: string[] = [];
  const [r] = saveEditedFeature([rec({ id: 'r', sequence })], 'r', -1,
    { type: 'CDS', name: 'c', start: 0, end: sequence.length, strand: 1, metadata }, m => logs.push(m));
  expect(r.features[0].metadata?.translation).toBeUndefined();
  expect(r.features[0].metadata?._translationSource).toBe('removed');
  expect(logs).toHaveLength(1); expect(logs[0]).toContain(reason);
});

it.each(['CDS', 'misc_feature'])('refuses an empty-part %s edit without changing the record or translation lane', type => {
  const original = feat({ type, name: 'protected', end: 9, segments: [{ start: 0, end: 9 }],
    metadata: type === 'CDS' ? { translation: 'MK', _translationSource: 'imported' } : { note: 'keep' } });
  const record = rec({ id: 'r', sequence: 'ATGAAATAA', features: [original] });
  const options = { showAnnotations: false, translationVisible: true, showTracks: false };
  const before = computeRecordLayouts([record], options)[0];
  expect(before.translationLanes.forward).toBe(type === 'CDS' ? 1 : 0);
  const log = vi.fn();
  const [saved] = saveEditedFeature([record], 'r', 0, { ...original, segments: [], remoteParts: [] }, log);
  expect(saved).toBe(record);
  expect(saved.features[0]).toBe(original);
  expect(saved.features[0].metadata).toEqual(type === 'CDS' ? { translation: 'MK', _translationSource: 'imported' } : { note: 'keep' });
  expect(computeRecordLayouts([saved], options)[0].translationLanes).toBe(before.translationLanes);
  expect(log).toHaveBeenCalledExactlyOnceWith('WARNING: protected: a location must contain at least one segment; Save refused');
});

it('refuses replacing an undrawn bond location with a placed interval', () => {
  const bond = feat({ type: 'Bond', name: 'Bond', start: 0, end: 0, segments: [], locationString: 'bond(<2,6)' });
  const record = rec({ id: 'PROT', moleculeType: 'protein', sequence: 'MCAAVC', features: [bond] });
  const log = vi.fn();
  const [saved] = saveEditedFeature([record], record.id, 0, {
    ...bond, start: 1, end: 2, segments: [{ start: 1, end: 2 }], locationString: undefined,
  }, log);
  expect(saved).toBe(record);
  expect(log).toHaveBeenCalledExactlyOnceWith('WARNING: Bond: the imported bond location is read-only; Save refused');
});

it.each([0, -1])('keeps a remote-only location saveable at feature index %i', featureIndex => {
  const original = feat({ name: 'remote', segments: [{ start: 0, end: 5 }],
    remoteParts: [{ accession: 'AB123.1', start: 10, end: 16, strand: 1, index: 1 }] });
  const record = rec({ id: 'r', sequence: 'ATGAAATAA', features: featureIndex === -1 ? [] : [original] });
  const log = vi.fn();
  const [saved] = saveEditedFeature([record], 'r', featureIndex, { ...original, segments: [],
    remoteParts: [{ ...original.remoteParts![0], index: 0 }] }, log);
  expect(saved.features[0]).toMatchObject({ segments: [], remoteParts: [{ accession: 'AB123.1', start: 10, end: 16, strand: 1, index: 0 }] });
  expect(log).not.toHaveBeenCalled();
});

it('preserves the curated imported protein on a note-only Save with empty code-break rows', () => {
  const [record] = parseGenBank(`LOCUS       curated 9 bp DNA linear
FEATURES             Location/Qualifiers
     CDS             1..9
                     /translation="MQ"
ORIGIN
        1 atgaaataa
//`).records;
  const [feature] = record.features;
  const [saved] = saveEditedFeature([record], record.id, 0, {
    ...feature, metadata: { ...feature.metadata, note: 'checked' }, translationExceptions: [],
  });
  expect(saved.features[0].metadata).toMatchObject({ translation: 'MQ', _translationSource: 'imported', note: 'checked' });
});

it('removes an inherited protein version when an annotation stops being a CDS', () => {
  const feature = feat({ type: 'CDS', name: 'c', end: 9, segments: [{ start: 0, end: 9 }],
    metadata: { translation: 'MK', protein_id: 'AAA12345.1' } });
  const record = rec({ id: 'r', sequence: 'ATGAAATAA', features: [feature] });
  const notice = vi.fn();
  const [saved] = saveEditedFeature([record], 'r', 0, { ...feature, type: 'misc_feature' }, notice);
  expect(saved.features[0].metadata).not.toHaveProperty('protein_id');
  expect(notice).toHaveBeenCalledWith(expect.stringContaining('/protein_id "AAA12345.1" removed'));
});

it('keeps a circular CDS envelope and curated protein through note Save and project reopen', () => {
  const [record] = parseGenBank(`LOCUS       x 12 bp DNA circular
FEATURES             Location/Qualifiers
     CDS             join(10..12,1..3,7..9,4..6)
                     /translation="MQAF"
ORIGIN
        1 CAGTTTCCCATG
//`).records;
  const [feature] = record.features;
  const expected = {
    start: 0, end: 12, operator: 'join', strand: 1,
    segments: [{ start: 9, end: 12 }, { start: 0, end: 3 }, { start: 6, end: 9 }, { start: 3, end: 6 }],
    locationString: 'join(10..12,1..3,7..9,4..6)',
    metadata: { translation: 'MQAF', _translationSource: 'imported', note: 'checked' },
  };
  const [saved] = saveEditedFeature([record], record.id, 0, {
    ...feature, metadata: { ...feature.metadata, note: 'checked' }, translationExceptions: [],
  });
  const opened = parseProject(serializeProject({
    records: [saved], featureColors: {}, showAnnotations: true, showTranslation: true, showConservation: false,
  }));

  expect.soft(saved.features[0]).toMatchObject(expected);
  expect(opened).toMatchObject({ ok: true, project: { records: [{ features: [expected] }] } });
});

it('covers every annotated base in the region and focus of a shuffled circular join', () => {
  const [record] = parseGenBank(`LOCUS       x 12 bp DNA circular
FEATURES             Location/Qualifiers
     misc_feature    join(10..12,1..2,7..8,3..4)
ORIGIN
        1 ACGTACGTACGT
//`).records;
  const [feature] = record.features;
  expect(feature).toMatchObject({ start: 9, end: 8 });
  expect(featureSequenceViews(record, feature)).toMatchObject({ region: 'CGTACGTACGT', regionLength: 11 });
  expect(featureFocusTarget(record, feature)).toMatchObject({ start: 9, end: 8 });
  const gff = parseGFF3(exportToGff3([record]).text);
  expect(gff.features.x.find(feature => feature.type === 'misc_feature')).toMatchObject({ start: 9, end: 8 });
});
