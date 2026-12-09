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

import { checkTranslationWithResult, codeBreakNotices, hasTranslationMismatch } from '@/src/domain/bio/translation';
import { processTransposition, calculateConsensus } from '@/src/domain/bio';
import { parseGenBank } from '@/src/core/genbank/index';
import type { BioFeature } from '@/src/domain/bio/types';
import type { BioWorkerRequest, BioWorkerResponse } from '@/src/workers/protocol';
import { parseFasta } from '@/src/core/formats/fasta';
import { parseBED, parseGFF3, parseBedGraph, type AnnotationTrack } from '@/src/core/formats/annotations';

/** Pure router for bio-worker messages: maps a request to its response. */
export function handleBioMessage(msg: BioWorkerRequest): BioWorkerResponse {
  const response = routeBioMessage(msg);
  return { ...response, requestId: msg.requestId, workspaceRevision: msg.workspaceRevision, incomingCategory: msg.type === 'PARSE_GENBANK'
    ? response.type === 'PARSE_SUCCESS' && response.records.length ? (response.records[0].moleculeType === 'protein' ? 'protein' : 'nucleotide') : undefined
    : msg.incomingCategory };
}

function routeBioMessage(msg: BioWorkerRequest): BioWorkerResponse {
  if (msg.type === 'PROCESS_RECORDS') {
    try {
      const transposed = processTransposition(msg.records);
      const consensus = calculateConsensus(transposed);
      return { type: 'SUCCESS', records: transposed, consensus };
    } catch (error) {
      return { type: 'ERROR', error: (error as Error).message };
    }
  } else if (msg.type === 'PARSE_GENBANK') {
    try {
      const parsed = parseGenBank(msg.content);
      if (parsed.findings.some(f => f.tier === 'refuse')) {
        const categories = [...msg.content.matchAll(/^LOCUS\s+.*?\s\d+\s+(bp|aa)(?=\s|$)/gmi)].map(m => m[1].toLowerCase() === 'aa' ? 'protein' as const : 'nucleotide' as const);
        return { type: 'PARSE_REFUSED', filename: msg.filename, ...parsed, categories };
      }
      const notices: string[] = [];
      parsed.records = parsed.records.map((record, index) => {
        const features = record.features.map(feature => {
          const { feature: checked, result } = checkTranslationWithResult(feature, record);
          if (result) for (const notice of codeBreakNotices(result)) notices.push(notice);
          if (result && hasTranslationMismatch(checked, result)) {
            parsed.findings.push({
              tier: 'warning', code: 'translation-mismatch', record: { name: record.id, index: index + 1 },
              feature: { key: checked.type, name: checked.name },
              message: 'Stored /translation differs from the DNA-derived protein.',
            });
          }
          return checked;
        });
        return { ...record, features };
      });
      return { type: 'PARSE_SUCCESS', filename: msg.filename, ...parsed, codeBreakNotices: notices };
    } catch (error) {
      return { type: 'ERROR', error: (error as Error).message };
    }
  } else if (msg.type === 'PARSE_FASTA') {
    try {
      return { type: 'FASTA_SUCCESS', filename: msg.filename, workspaceRevision: msg.workspaceRevision, incomingCategory: msg.incomingCategory, alignedData: parseFasta(msg.content), asAlignment: msg.asAlignment };
    } catch (error) {
      return { type: 'ERROR', error: (error as Error).message };
    }
  } else {
    // PARSE_ANNOTATIONS
    try {
      const ext = msg.filename.split('.').pop()?.toLowerCase();
      let parsed: Record<string, AnnotationTrack[] | BioFeature[]>;
      let details: ReturnType<typeof parseGFF3>['details'] = {};
      let gffNotices: ReturnType<typeof parseGFF3>['notices'] | undefined;
      let gffLandmarks: ReturnType<typeof parseGFF3>['landmarks'] | undefined;
      const parseGff = () => {
        const result = parseGFF3(msg.content);
        details = result.details;
        gffNotices = result.notices;
        gffLandmarks = result.landmarks;
        return result.features;
      };
      if (ext === 'bed') parsed = parseBED(msg.content, msg.filename);
      else if (ext === 'gff' || ext === 'gff3') parsed = parseGff();
      else if (ext === 'bedgraph') parsed = parseBedGraph(msg.content, msg.filename);
      else if (msg.content.includes('\t') && msg.content.split('\n')[0].split('\t').length === 9) {
        parsed = parseGff();
      } else {
        parsed = parseBED(msg.content, msg.filename);
      }
      return { type: 'ANNOTATIONS_SUCCESS', annotations: parsed, details, idMap: msg.idMap, ...(gffNotices && { gffNotices }), ...(gffLandmarks && { gffLandmarks }) };
    } catch (error) {
      return { type: 'ERROR', error: (error as Error).message };
    }
  }
}
