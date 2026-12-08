---
title: "Feature locations: one canonical INSDC location tree"
status: proposed
date: 2026-12-08
areas: ["locations", "genbank", "gff3", "project", "selection", "translation", "editor", "viewer"]
prs: []
issues: [316, 307, 332, 231, 246]
superseded_by: null
summary: "A feature's location is stored only as a checked INSDC location tree (site, base, span, remote, bond, opaque bond, join, order, complement, with partial markers and NCBI ambiguity ranges on each boundary); envelope, evaluation-ordered parts, written order, strand, operator, GFF3 rows and INSDC text are pure functions of it, and every writer's output must read back through the one reader to the same tree."
---
# Feature locations: one canonical INSDC location tree — design

## Decision and scope

The owner chose option A of [#316](https://github.com/JoaoVictorDaijo/dunceious/issues/316) on
2026-11-18: one canonical INSDC location tree is the only stored geometry. The envelope,
evaluation-ordered segments, written order, feature strand and operator become pure functions of
the tree. GenBank and GFF3 codecs, the project file, selection clipping, translation and the
editor all go through it.

This spec settles the four points that decision left open:

1. the node types and where partial markers and NCBI `start_range`/`end_range` ranges live
   ([Model](#model));
2. the project-file migration ([Project file](#project-file-format-3-and-migration));
3. the order of the rewrite, in PR-sized steps ([Rewrite order](#rewrite-order));
4. the independent oracles, checked against their sources ([Oracles](#oracles)).

It also records the study #316 asks for: every reader and writer of today's location fields and
the invariants each assumes ([Study](#study-readers-and-writers-today)), the location contract
written down once ([Contract](#the-location-contract)), and the read-back rule
([Read-back](#the-read-back-rule)).

The design changes how a location is stored, not which locations Dunceious accepts. Every form
the GenBank import validation accepts or refuses today keeps that verdict. The results this design
changes on purpose are listed in [Result changes](#result-changes).

Code was read at `develop`
[`33bf3aa`](https://github.com/JoaoVictorDaijo/dunceious/tree/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d).
Its non-test sources are identical to `39f5248`, the merge of PR #331.

## Usage, recovery and size

**Who uses it.** Every feature on every record goes through location code: import, drawing,
details, translation, selection export, alignment display, GenBank, GFF3 and project export.
Scientists read the coordinates, sequences and proteins as evidence. Multi-interval,
origin-crossing, partial and mixed-strand features are a minority of features, but common in
bacterial, organelle and viral records, the records Dunceious is used for.

**What repairs a wrong outcome today.** A user who notices can re-import the source file. Nothing
repairs a wrong protein or span the user does not notice, and nothing repairs a project file whose
stored geometry was rewritten. The six #313 review rounds found defects of that kind:
silent, plausible, and in the same modules.

**Size.** A rewrite of the location core (`src/domain/bio/` location modules), both codecs'
location handling, the project file's location section, selection clipping and the editor's
geometry. Roughly 40 non-test source files read a location field today. The rewrite is split
into nine PRs after the corpus PR, each reviewable alone, using expand and contract (add the tree,
move readers over, drop the old fields).

## Standards

Governing documents, read from the pinned copies (`pnpm standards:fetch`):

- **INSDC Feature Table Definition 11.4, §3.4** (`insdc-ft`):
  - §3.4.2.1 lists the descriptors: "(a) a single base number (b) a site between two indicated
    adjoining bases (c) a single base chosen from within a specified range of bases (not allowed
    for new entries) (d) the base numbers delimiting a sequence span (e) a remote entry identifier
    followed by a local location descriptor (i.e., a-d)".
  - Sites: "The permitted formats for this descriptor are n^n+1 (for example 55^56), or, for
    circular molecules, n^1, where "n" is the full length of the molecule".
  - Partial ends: "The '<' and '>' symbols may be used with the starting and ending base numbers
    to indicate that an end point is beyond the specified base number."
  - Form (c): "it is illegal to use "a single base from a range" (c) either on its own or in
    combination with the "sequence span" (d) descriptor for newly created entries."
  - §3.4.2.2 operators: `complement`, `join` ("joined (placed end-to-end) to form one contiguous
    sequence"), `order` ("nothing is implied about the reasonableness about joining them"), and
    "combinations of "join" and "order" within the same location (nested operators) are illegal."
  - §3.4.2: "Base locations beyond the range of the presented sequence may not be used in
    location descriptors, the only exception being location in a remote entry".
- **GFF3 1.26** (`gff3`): 1-based inclusive `start ≤ end`; an origin-crossing feature sets
  "end = the position of the end + the length of the landmark feature"; the landmark carries
  `Is_circular=true`; "All lines that share an ID must collectively represent a single feature";
  CDS rows "MUST have have a defined phase field"; zero-length features have start = end.
- **NCBI GFF3 unofficial attributes**
  ([about NCBI GFF3](https://www.ncbi.nlm.nih.gov/datasets/docs/v2/reference-docs/file-formats/annotation-files/about-ncbi-gff3/#unofficial-attributes),
  read 2026-12-08): `start_range`/`end_range` are "two integers (or a '.' for an unknown value)
  separated by a comma, where the two values indicate the range of ambiguity for that boundary";
  "The start_range attribute applies to column 4, and end_range applies to column 5." `partial`
  "Indicates that the feature is considered to be partial, either internally or at one or both
  ends." `part=X/Y` gives the row order.
- **Recorded rules:** [LOC-1 to LOC-8](../standards/locations.md),
  [FMT-9](../standards/formats.md#fmt-9-gff3-attachment-to-the-named-landmark),
  [FMT-11](../standards/formats.md#fmt-11-strand-relative-gff3-cds-phase),
  [FMT-14](../standards/formats.md#fmt-14-private-project-schema), and the owner decisions of
  2026-11-06 recorded in [the operator, sites and remote spec](2026-11-06-locations-operator-sites-remote.md).

## Oracles

Both oracles #316 names were checked against their sources on 2026-12-08. Neither is installed in
this environment, so **no run was made for this spec**; the checks below come from their source
code and documentation.

### Biopython 1.88 (GenBank reader, `CompoundLocation`)

Biopython 1.88 (PyPI, released 2026-08-06) is the current release and the version the existing
conformance results pin (`docs/standards/conformance/result-biopython-1.88.txt`). Read from
[`Bio/SeqFeature.py`](https://github.com/biopython/biopython/blob/biopython-188/Bio/SeqFeature.py)
and [`Bio/SeqIO/InsdcIO.py`](https://github.com/biopython/biopython/blob/biopython-188/Bio/SeqIO/InsdcIO.py)
at tag `biopython-188`:

- **One stored structure, but flat, not a tree.** `Location.fromstring` returns a
  `SimpleLocation` or a `CompoundLocation(parts, operator)`. `parts` is a flat list of
  `SimpleLocation`s, each with its own `strand` and optional `ref` (the remote accession), in
  evaluation order: for `complement(join(...))` the parts are reversed and all get strand −1.
  `start` and `end` are derived (minimum and maximum of the parts). #316's comparison holds in
  part: Biopython keeps one source of truth with derived envelope and strand, but it stores the
  evaluated list, not the written tree.
- **It rejects nested complements.** A `complement()` inside `complement(join(...))` raises
  "double complement", so J4, J5 and W2 have no Biopython result (already recorded in the
  conformance README). The written order of a nested location cannot be compared with Biopython.
- **Positions.** `ExactPosition`, `BeforePosition` (`<`), `AfterPosition` (`>`),
  `WithinPosition` (`(a.b)`), `OneOfPosition`, `BetweenPosition`. `10^11` reads as
  `SimpleLocation(10, 10)` and `1000^1` on a circular 1000-base record as `(1000, 1000)`.
- **Mixed strands.** `CompoundLocation.strand` is `None` when the parts' strands differ.
- **Writer convention.** `_insdc_location_string` writes a compound location whose strand is −1 as
  `complement(op(reversed parts))`, and any other as `op(...)` with `complement()` around each
  minus part. A one-base exact span is written as `n`, a zero-length one as `n^n+1` or `len^1`.
- `SeqFeature.extract` needs the referenced records for remote parts; its docs say only `join`
  compounds are supported, while the pinned O1 result shows it concatenating an `order()`.

**Use as oracle:** for every location Biopython accepts, the tree's evaluated parts (start, end,
strand, `<`/`>`, accession) and operator must equal Biopython's `parts` and `operator`, and the
joined feature sequence must equal `extract()`. Written order, nesting, sites versus empty
intervals, and anything Biopython rejects use the INSDC text applied by hand
(`docs/standards/conformance/oracle.py`).

### GenomeTools 1.6.7 (`gt gff3validator`)

v1.6.7 is the latest release on [GitHub](https://github.com/genometools/genometools/releases).
Read from
[`src/tools/gt_gff3validator.c`](https://github.com/genometools/genometools/blob/v1.6.7/src/tools/gt_gff3validator.c),
[`src/extended/gff3_parser.c`](https://github.com/genometools/genometools/blob/v1.6.7/src/extended/gff3_parser.c),
[`gff3_in_stream.c`](https://github.com/genometools/genometools/blob/v1.6.7/src/extended/gff3_in_stream.c)
and [`cds_check_visitor.c`](https://github.com/genometools/genometools/blob/v1.6.7/src/extended/cds_check_visitor.c):

- It checks syntax and nine columns, unique `ID`s, and that rows sharing an `ID` (a
  "multi-feature") share seqid, source, type, `Parent` and `Name`. A **different strand on such
  rows is only a warning** ("possible in rare cases").
- It refuses a feature outside its `##sequence-region` unless the region's landmark has
  `Is_circular=true`, and refuses any `Is_circular` value other than `true`.
- Its CDS check walks the CDS rows of one parent from the first, reversed when the first row is on
  the minus strand, and requires each later phase to follow from the lengths before it.
  **It has no notion of evaluation order**, so its phase verdict is an oracle only for same-strand
  CDS rows in coordinate order. For trans-spliced, mixed-strand or origin-split CDS rows the
  corpus records gt's complaint as expected. Whether gt sorts the rows before this walk was not
  verified.

**Use as oracle:** every GFF3 file Dunceious writes for the corpus passes `gt gff3validator`
(with the stated phase exception). gt says nothing about written order, private attributes or
the INSDC meaning of rows; those use the hand oracle and the read-back rule.

### Other oracles kept

- The 13 NCBI `table2asn` 1.29.324 terminal-stop cases pinned by #278.
- The NCBI annotwriter GFF3 fixtures (`src/core/formats/__tests__/fixtures/ncbi-gff3/`), compared
  with their GenBank translations.
- The conformance fixture cases J1–J5, W1, W2, O1, P1, S1, C1–C3.

### How the oracles run

As today: a script per tool under `docs/standards/conformance/` produces pinned outputs that are
committed and read by Vitest. CI runs no Python or gt. A pinned output records the tool version
and command. Regenerating them needs Biopython 1.88 and GenomeTools 1.6.7 installed locally.

## Study: readers and writers today

### Fields and who writes them

Paths are relative to `src/`. "Writers" set the field; "readers" are the main consumers.

| Field | Writers | Main readers | Invariant each reader assumes |
|---|---|---|---|
| `start`/`end` (envelope) | `parseLocation` via `featureEnvelope` (`core/genbank/locationParser.ts:203`); GFF3 import min/max (`core/formats/gff3.ts:567-568`) or `featureEnvelope` (`:593`); `clipFeature` plain min/max (`domain/bio/intervals.ts:173`); `processTransposition` (`domain/bio/coordinate.ts:173`); editor via `featureEnvelope` (`app/logic/featureManager.ts:56`) | drawing, lane packing, length, focus, GFF3 export of segment-less features, attachment topology | `end < start` means an origin wrap; the envelope covers every local part |
| `strand` | parser majority vote, ties to +1 (`locationParser.ts:195`) or first interval, remote included (`:200`); GFF3 majority (`gff3.ts:590`); editor | `getFeatureStrand` (about 20 callers), extraction for uniform features, GFF3 column 7 | uniform features: the strand of every part; mixed: none defined |
| `segments` | parser; GFF3 import and origin split (`gff3.ts:519-545`); `clipFeature`; `selectionGeometry`; `processTransposition`; editor | almost every reader | evaluation order when any part has its own strand, written order otherwise; strand on every part or none |
| segment `strand` | parser when nested or mixed (`locationParser.ts:180`); `storedLocalParts` fills it when only a remote part differs (`domain/bio/featureParts.ts:60`) | extraction, translation, GFF3, drawing | present only for mixed or nested features, which `storedLocalParts` breaks |
| `partialStart`/`partialEnd` | parser; GFF3 import (`gff3.ts:441-447`); clipping (`intervals.ts:108`); attachment (`app/logic/bioResponse.ts:40`) | 5′/3′ partial (`domain/bio/locationFlags.ts:102`, `:112`), translation stop, GenBank and GFF3 export | the marker stays on the end it was written on through every reshaping |
| `gffStartRange`/`gffEndRange` | GFF3 import; origin unroll (`core/formats/gff3Rows.ts:41`); clipping (`intervals.ts:108`); attachment; editor strips stale ones (`featureManager.ts:65`) | GFF3 export (`gff3.ts:167`) | `boundary` equals the segment's boundary; `lostAtOriginSplit` keeps virtual coordinates |
| `locationString` | GenBank import (`core/genbank/featureParser.ts:104`); bond clipping rewrites it (`intervals.ts:253`); cleared by every edit, clip and partial change | GenBank export writes it unchecked (`core/genbank/serialize.ts:136`); display; `isOrderLocation`, `isNestedComplementLocation`, `isUndrawnProteinBond` fall back to it | re-parses to the structured fields, which no writer checks |
| `operator` | parser; GFF3 import infers `join` for more than one interval (`gff3.ts:582`); clipping keeps it | `isOrderLocation`, `isJoinedLocation`, `definesOneSequence` | — |
| `betweenBases` | parser; GFF3 `insdc_site` (`gff3.ts:432`); dropped by GFF3 import for more than one interval (`gff3.ts:580`) | `isBetweenBasesSite` | implies `start === end`, checked only by that helper |
| `writtenOrder` | parser; GFF3 `insdc_written_order`; `keptWrittenOrder`, `expandedWrittenOrder`; editor | `writtenOrderSegments` → envelope, connectors, frameshift junctions; GenBank nested rebuild | a permutation of the segment indices; kept aligned with `segments` through every reshaping |
| `remoteParts` | parser; GFF3 `insdc_remote`; `keptRemoteParts`, `expandedRemoteParts` | extraction refusal, length text, GenBank and GFF3 export | `index` counts local and remote intervals in stored order, a meaning three helpers compute differently |
| `biological` | `processTransposition` | display copies: tooltip, translation, codon marks | holds the source geometry; never persisted |
| `metadata._gffPhases`, `_gffPhaseState` | GFF3 import (`gff3.ts:544`, `:571`, `:610`) | GFF3 phase reuse (`gff3.ts:85-116`); GenBank `codon_start` (`serialize.ts:222`) | aligned with `segments`; deleted only by clipping and edits |
| `metadata._gffStrand` | GFF3 import of `.`/`?` (`gff3.ts:455`) | `getFeatureStrand` (`domain/bio/strand.ts:27`), GFF3 export | — |

### The same quantity derived in several places

- **Envelope:** `featureEnvelope` (LOC-6 rule), `clipFeature` (min/max), `processTransposition`
  (transposes the stored envelope), GFF3 import (min/max unless the row is extended or the order
  is authoritative).
- **Written order:** `writtenOrderSegments` (uses `writtenOrder`, else reverses on a text test),
  `keptWrittenOrder`, `expandedWrittenOrder`, the GenBank nested rebuild, and GFF3 export, which
  writes an identity order when rows are non-monotonic (`gff3.ts:241-250`).
- **Per-part strand:** `evaluatedIntervals` and `formatInsdcLocation` include remote strands;
  `clipFeature`, `removedTranscriptionBases`, `extractLocatedSequence` and
  `resolvedTranslationFeature` use segment strands only.
- **Remote `index`:** inserted into the pre-split list (`formatInsdcLocation`), shifted past split
  pieces (`expandedRemoteParts`), or inserted into the stored list (`keptRemoteParts`,
  `evaluatedIntervals`).
- **First and last partial end:** computed three times (`locationFlags.ts`, `intervals.ts:155`,
  `insdcLocation.ts:56`).
- **Validity:** `validateLocation` (`core/genbank/locationValidation.ts:42`) is a regular-expression
  pass over the text that runs before, and separately from, the parser.

### Export deciding what a location means without import

| Where | Decision | Reads its own output back? |
|---|---|---|
| `serialize.ts:129-136` | writes `locationString` as stored, whatever the fields now say | no |
| `serialize.ts:131-134` | GenPept bond omission predicts how import would read the text (F7) | no |
| `serialize.ts:76-125` | rebuilds the nested written form | **yes**, and falls back to evaluation order without notice when the rebuild fails (`:144`, F3) |
| `serialize.ts:145-148` | one-part `order()` CDS omission, decided by a regular expression on the output | no |
| `insdcLocation.ts:53` | splits a wrapped segment into two descriptors under `operator ?? 'join'` | no |
| `gff3.ts:241-250` | invents `insdc_interval_strands` and an identity order for non-monotonic rows | no |
| `gff3Rows.ts:63-89` | merges two pieces into one extended row when strand, rank, partials, remote and phase line up | no; import re-splits at `gff3.ts:519-545` |
| `gff3.ts:217`, `:590` | writes `insdc_parent_strand` only when the majority differs; import recomputes the majority | no |
| `gff3.ts:230-236` | writes a site at `feature.start`, ignoring segments | no |

### Found during the study

These are not in #316's tables. Each becomes a corpus case; the redesign removes the cause.

| # | Finding | Location |
|---|---|---|
| S1 | Aligned display copies keep `writtenOrder` and `remoteParts` while `processTransposition` splits wraps and drops parts that start on a gap, so connectors fall back to the text heuristic in the aligned view. Display only. | [coordinate.ts:166-173](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/domain/bio/coordinate.ts#L166-L173) |
| S2 | The feature strand of a mixed-strand location is a majority vote with ties to +1, an invented rule. Biopython 1.88 leaves it undefined (`None`). | [locationParser.ts:195](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/core/genbank/locationParser.ts#L195), [gff3.ts:590](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/core/formats/gff3.ts#L590) |
| S3 | `storedLocalParts` writes a strand onto every local segment when only a remote part differs, and clipping keeps it, breaking the "strand only when mixed" invariant that other readers test. | [featureParts.ts:60](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/domain/bio/featureParts.ts#L60) |
| S4 | `_gffPhases` survives a wrap split in `selectionGeometry` and a segment-count change in `processTransposition`, so cached phases can stop lining up with the parts. Whether a reader then uses the stale phases was not traced. | [intervals.ts:241](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/domain/bio/intervals.ts#L241) |
| S5 | GFF3 export skips a feature whose split leaves no segment and is not a site, without a report. Reachability from valid input was not checked. | [gff3.ts:311](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/core/formats/gff3.ts#L311) |
| S6 | GFF3 import never consumes `partial=true`, so it stays in metadata and is written again. Correct for an internal partial today; wrong once the editor can remove a marker. | [gff3.ts:395-470](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/core/formats/gff3.ts#L395-L470) |

## The location contract

This is the contract every reader and writer obeys. Numbers are 0-based half-open, as in the rest
of the app; codecs convert at their boundary.

- **C1. One stored location.** A feature's location is one `LocationTree`. No other stored field
  describes where the feature is. Everything else is computed from the tree and the record frame
  (length, topology, alphabet).
- **C2. The tree is the written form.** Its leaf order is the order INSDC text writes the
  intervals (§3.4.2.2 examples). Printing it gives the INSDC text, with whitespace and line wraps
  removed.
- **C3. Evaluation order is derived.** `complement(X)` evaluates to the reverse of X's evaluation
  with every strand flipped; `join`/`order` evaluate their items in order (§3.4.2.2). This is the
  biological order every sequence, translation and 5′/3′ reader uses.
- **C4. `join` and `order` never mix** in one tree (§3.4.2.2). The operator of a tree is the kind
  of its list nodes, or none.
- **C5. Boundaries carry their own uncertainty.** `<` belongs to a span's lower base, `>` to its
  upper base (§3.4.2.1), on either strand. An NCBI ambiguity range belongs to the boundary it
  describes, not to a GFF3 row.
- **C6. Local coordinates lie in the record.** A local leaf lies within `[0, length]`; only a
  remote leaf may lie beyond it (§3.4.2). Spans are non-empty and ascending; an origin crossing is
  a `join` of the high-side and low-side spans (LOC-6).
- **C7. Sites are zero-length** boundaries: `n^n+1`, or `len^1` only on a circular record of
  length `len` (§3.4.2.1). A site is never a span end and never remote (LOC-5, as today).
- **C8. Remote leaves are never local bases.** A feature with a remote leaf defines no local
  sequence, translation or early-stop flag (LOC-8).
- **C9. `order()` defines no sequence** (LOC-2); a single leaf or a `join` with no remote leaf
  defines one.
- **C10. Every tree is checked when built.** The reader, the GFF3 builder, the editor operations,
  selection clipping and the project loader all return trees through one checker. An unchecked
  tree never reaches a feature.
- **C11. Every writer's output reads back to the same tree** ([Read-back](#the-read-back-rule)).
  What a format cannot carry is named in the export report, never dropped silently.
- **C12. Same input, same tree.** Building a tree depends only on the input text, the record frame
  and, for GFF3, the documented FMT-11 precedence; never on iteration order, worker count or
  locale.

## Model

### Node types

```ts
// src/domain/bio/location/types.ts (new)

/** A record's frame: what a location is read and printed against. */
export interface LocationFrame {
  length: number;
  circular: boolean;
  alphabet: 'nucleotide' | 'protein';
}

/**
 * NCBI GFF3 `start_range=.,N` or `end_range=N,.` whose finite value differs from column 4 or 5:
 * the inner limit of the boundary's range of ambiguity, as GFF3 import reads it today.
 */
export interface AmbiguityRange {
  /** 0-based boundary position of the finite value. */
  limit: number;
}

export interface Boundary {
  /** 0-based boundary position: a span's start (inclusive) or end (exclusive). */
  at: number;
  /** INSDC `<` on a lower boundary, `>` on an upper one (§3.4.2.1). */
  beyond?: true;
  /** GFF3 provenance; INSDC cannot express it. */
  ambiguity?: AmbiguityRange;
}

/** `467`, `<467` or `>467`: one base, printed as a single number. */
export interface BaseLeaf { kind: 'base'; at: number; beyond?: 'lower' | 'upper' }
/** `34..456` with its two boundaries. */
export interface SpanLeaf { kind: 'span'; lower: Boundary; upper: Boundary; gffPhase?: 0 | 1 | 2 }
/** `n^n+1`, or `len^1` on a circular record: the boundary after base n. */
export interface SiteLeaf { kind: 'site'; after: number }
/** `J00194.1:100..202`: a base or span in another entry, in that entry's coordinates. */
export interface RemoteLeaf { kind: 'remote'; accession: string; target: BaseLeaf | SpanLeaf }
/** GenPept `bond(a)` or `bond(a,b)`, residues 0-based. */
export interface BondLeaf { kind: 'bond'; residues: [number] | [number, number] }
/** Any other GenPept text containing `bond(`: kept unchanged, not drawn. */
export interface OpaqueLocation { kind: 'opaque'; text: string }

export interface ComplementNode { kind: 'complement'; item: LocationNode }
export interface ListNode { kind: 'join' | 'order'; items: LocationNode[] }

export type LocationNode = BaseLeaf | SpanLeaf | SiteLeaf | RemoteLeaf | ComplementNode | ListNode;

export interface LocationTree {
  root: LocationNode | BondLeaf | OpaqueLocation;
  /** GFF3 column 7 `.` or `?`, which INSDC cannot express; absent means stranded. */
  gffUnstranded?: '.' | '?';
}
```

Rules for each node, enforced by the checker (C10):

| Node | Rules |
|---|---|
| `base` | `0 ≤ at < length`; `beyond: 'lower'` prints `<n`, `'upper'` prints `>n`, as the parser reads them today |
| `span` | `0 ≤ lower.at < upper.at ≤ length`; `lower` may carry `beyond` (`<`), `upper` may carry `beyond` (`>`), never the reverse (#298 refusal kept); `1..1` and `1` stay distinct leaves |
| `site` | `1 ≤ after < length`, or `after === length` only when circular (prints `len^1`) |
| `remote` | accession matches `^[A-Za-z][A-Za-z0-9_]*\.\d+$` (§3.4.2.1(e), as today); target bounds only `≥ 0` and ascending; a remote site stays refused |
| `bond`, `opaque` | protein frame only, and only as the root; the GenPept rules in locations.md are unchanged |
| `complement` | any depth; `complement(complement(x))` is representable, though no builder produces it |
| `join`, `order` | at least one item; a tree holds list nodes of one kind only (C4); a one-item list is kept so export writes back what was read |
| `ambiguity` | on a GFF3-built or GFF3-attached boundary only, and only with `beyond`; `limit` is a boundary position in the frame (virtual coordinates past `length` allowed on a circular record) |
| `gffPhase` | on a GFF3-built CDS span only; dropped by any operation that changes that span or the reading frame |

### Where markers and ranges live

- **Partial markers** live on the boundary they were written on: `span.lower.beyond` is `<`,
  `span.upper.beyond` is `>`. This keeps today's per-end storage (decision 10 of the
  [2026-11-06 spec](2026-11-06-locations-operator-sites-remote.md#decisions-on-the-second-draft))
  and removes `partialStart`/`partialEnd` as separate fields. 5′/3′ partiality is derived (below).
- **NCBI ambiguity ranges** live on the same boundary as `ambiguity`, in 0-based boundary
  coordinates. GFF3 import reads only `start_range=.,N` and `end_range=N,.` today, the form NCBI
  says its files always use, and keeps the limit only when it differs from the column; the tree
  keeps the same limit. Any other value stays in metadata and is written back, as today. They replace `gffStartRange`/`gffEndRange` and `lostAtOriginSplit`: the tree never holds a
  split row, so a limit that does not fit an emitted GFF3 row is decided at export, which names it
  (FMT-11, unchanged).
- A GFF3 range implies the INSDC marker on that boundary: the GFF3 builder sets `beyond` whenever
  it sets `ambiguity`. Printing INSDC writes `<`/`>` and drops the range, naming the feature and
  range in the export report. INSDC 11.4 forbids form (c) for new entries, so no `(a.b)` form is
  written. This closes R6-4 and F1 as the standard settles them.

### INSDC forms and their trees

| INSDC text | Tree |
|---|---|
| `467` | `base(466)` |
| `<345..500` | `span(<344, 500)` |
| `123^124` | `site(after 123)` |
| `120^1` (circular, length 120) | `site(after 120)` |
| `join(12..78,134..202)` | `join[span, span]` |
| `complement(join(2691..4571,4918..5163))` | `complement(join[span, span])` |
| `join(complement(4918..5163),complement(2691..4571))` | `join[complement(span), complement(span)]` |
| `complement(join(complement(1..2),5..6))` (J4) | `complement(join[complement(span), span])` |
| `join(1..100,J00194.1:100..202)` | `join[span, remote(J00194.1, span)]` |
| `order(1..3,11..13)` | `order[span, span]` |
| `join(115..120,1..5)` (circular) | `join[span(114,120), span(0,5)]` |
| `bond(12,30)` (protein) | `bond(11, 29)` |
| `bond(1 2,6)` (protein) | `opaque("bond(1 2,6)")` |

### Derived views

Each is a pure function of `(tree, frame)`, in `src/domain/bio/location/`. "Replaces" names the
field or function it retires.

| View | Definition | Replaces | Oracle |
|---|---|---|---|
| `evaluatedParts` | leaves in evaluation order (C3), each with strand, 0-based bounds, markers, accession and its leaf path | `segments` (local), `remoteParts`, `storedLocalParts`, `evaluatedIntervals` | Biopython `parts`; hand oracle for J4, J5, W2 |
| `writtenLeaves` | in-order leaves | `writtenOrder`, `writtenOrderSegments`, `keptWrittenOrder`, `expandedWrittenOrder` | INSDC text by hand |
| `operatorOf` | the list kind, or none | `operator`, `isOrderLocation` | Biopython `operator` |
| `featureStrand` | `1`, `-1`, or `'mixed'` when local and remote leaves differ | `strand`, `getFeatureStrand` for locations | Biopython `strand` (`None` = mixed) |
| `envelope` | LOC-6 unchanged: linear min/max of local parts; on a circular record, the written-order rule (first descent splits high and low sides, a part starts at base 1) | `start`/`end`, `featureEnvelope`, every min/max copy | LOC-6 hand cases, W1, W2, phiX174 |
| `isSite`, `definesOneSequence`, `isJoined` | from the root and leaves (C7–C9) | `betweenBases`, `isBetweenBasesSite`, `locationFlags.ts` helpers | LOC-2, LOC-5, LOC-8 cases |
| `fivePrimePartial`, `threePrimePartial` | the marker on the first or last local part's 5′ or 3′ boundary in evaluation order | `isFivePrimePartialLocation`, `isThreePrimePartialLocation` | 13 `table2asn` cases |
| `printInsdc` | the INSDC text, or `no-insdc-form` with a reason | `locationString`, `formatInsdcLocation`, the GenBank nested rebuild | read-back rule; Biopython round trip |
| `gff3Rows` | rows in evaluation order; a plus-strand `len`→`0` seam (or the minus mirror) with no marker at the seam becomes one extended row (GFF3 1.26); phases from `gffPhase` or FMT-11 | `gffExportParts`, `unrollGffRow`, `collapseOriginSeam` | gt 1.6.7; read-back rule; NCBI fixtures |
| `displayParts` | `evaluatedParts` mapped through an alignment's column lookup, markers kept | `biological` and transposed `segments` | #307 case; unaligned view equality |

`featureStrand` returning `'mixed'` removes S2's majority vote. Readers that need one direction
for a mixed feature (an arrowhead, a GFF3 column) use each part's strand.

## The read-back rule

**Every writer's output reads back through the one reader to the same tree.** For each format:

- **INSDC text** (GenBank, GenPept, display): `readInsdc(printInsdc(t), frame)` equals `t`
  without its GFF3 provenance (`ambiguity`, `gffPhase`, `gffUnstranded`). GenBank export checks
  this per feature at run time. A feature that fails is omitted and named in the export report;
  nothing is written that reads back differently. This decides GenPept bond omission (F7) by
  running the text through the reader, as #316 suggests, and removes the unchecked
  `locationString` write.
- **GFF3:** reading back a feature's rows with the GFF3 builder gives `t`. GFF3 export checks
  this per feature at run time with the same omit-and-name rule. What GFF3 cannot carry without
  Dunceious's private attribute (below) is listed in the report.
- **Project file:** loading what was saved gives the same trees; checked by tests over the corpus,
  since the project writes the tree itself.

The corpus checks the rule for every case and every writer. The runtime checks cost one parse per
exported feature.

## Codecs

### The reader

`readInsdc(text, frame): LocationTree | LocationRefusal` is a recursive-descent parser over the
§3.4 grammar. It replaces `parseLocation`, `evaluate`, `parseCoord`, the regular-expression
checks of `validateLocation` and the guards (`guardSiteSpanEnd`, `guardOneOfPosition`,
`guardRemoteSite`). Every refusal keeps today's code and message
(`malformed-location`, `unsupported-location`, `location-out-of-range`, `missing-location`), so
#298's validation contract and its tests stand unchanged. Line joining before the reader stays as
it is (F5 and F6 are owner-settled).

### GenBank and GenPept

- Import: `readInsdc` on the joined location text. No other location field is set.
- Export: `printInsdc` plus the read-back check. The one-part `order()` CDS omission (owner
  decision 2026-11-18, LOC-2) is decided on the tree (`operatorOf` and leaf count), not on the
  output text.
- A written order that no INSDC nesting can express cannot exist: the tree is the written order.
  F3's silent fallback goes away. A GFF3-built tree is written in its canonical form (below), and
  its envelope already follows that form.

### GFF3 import: building the tree

Row grouping and evaluation order follow FMT-11's precedence unchanged. The builder turns the
evaluated rows into a tree in the canonical form Biopython 1.88's writer uses:

1. One row: a leaf (`site` for a zero-length row with `insdc_site=true`), inside `complement()`
   when the row is on the minus strand.
2. All rows on the minus strand: `complement(op[rows reversed])`.
3. Otherwise: `op[rows]`, each minus row inside its own `complement()`.

`op` is `order` with `insdc_operator=order`, otherwise `join`. An extended row becomes two spans
at the origin. `start_range`/`end_range` become `ambiguity` plus `beyond` on the boundary that
column 4 or 5 names. The CDS phase becomes `gffPhase`.

**One private attribute replaces five.** Export writes `insdc_location=<printInsdc text>` on
each row of a feature, percent-encoding `,` `;` `=` `&` as GFF3 1.26 requires. Import reads it
with `readInsdc`, then checks that `gff3Rows` of that tree gives the file's rows. If it does, the
tree is the attribute's; if not, import ignores the attribute with a notice naming the feature,
as FMT-11 rule 1 does today for invalid private attributes. `insdc_operator`, `insdc_site`,
`insdc_remote`, `insdc_written_order`, `insdc_interval_strands`, `insdc_parent_strand` and
`insdc_partial_*` stay readable for files older Dunceious versions wrote, and are no longer
written. Like the attributes it replaces, `insdc_location` is Dunceious's own, filling a GFF3 1.26
gap.

### GFF3 export

`gff3Rows` gives the rows. The origin seam rule is exact: two consecutive evaluated parts on the
same strand, the plus-strand one ending at `length` and the next starting at 0 (or the minus
mirror), with no marker or ambiguity at the seam, on a circular record, form one extended row.
FMT-11's range rules, phase continuity, `partial=true` and the `Is_circular` region row are
unchanged.

### GFF3 attachment

Attachment builds trees with the same builder against the matched record's frame. #332 and R6-1
are about which frame applies (the file's declaration or the loaded record's topology); they are
fixed separately on the current model, and the builder takes whichever frame that fix chooses.
Source-region bounds attach `ambiguity` and `beyond` to the source leaf's matching boundary
(`bioResponse.ts:40` today).

## Selection, transposition and translation

- **Selection clipping** is `clipTree(tree, range, frame) → { tree, losses }`. It clips each
  local leaf, drops leaves outside the range, and sets `beyond` on each kept boundary that was cut
  or that faced a dropped leaf (LOC-4 and decision 13). It keeps a site only when both neighbouring
  bases are selected, drops `gffPhase` and moves `ambiguity` as FMT-11 says. The result goes
  through the checker. Losses (dropped sites, bonds, one-part `order()` CDS) feed the existing
  named notices. Finding 29 (a fragment of a circular record exported as circular) is about the
  record frame, not the tree; it stays its own fix.
- **Alignment transposition** keeps the tree untouched and computes `displayParts` for the aligned
  view. Markers, written order and remote positions cannot be lost because nothing is copied.
  This removes #307's cause and S1.
- **Translation and feature sequence** read `evaluatedParts`, `definesOneSequence` and the 5′/3′
  views. TRANS-1 to TRANS-4 are unchanged.

## Editor operations

The feature-editor package ([#231](https://github.com/JoaoVictorDaijo/dunceious/issues/231),
[#246](https://github.com/JoaoVictorDaijo/dunceious/issues/246), and the `join`/`order` choice and
partial toggles left from PR #306) edits a tree through these operations. Each returns a checked
tree or the checker's problems with leaf paths, so Save can name the bad interval (#246).

| Operation | Effect |
|---|---|
| `setBoundary(leaf, side, at)` | moves one boundary; keeps `beyond` (decision 12); drops `ambiguity` and `gffPhase` on that leaf |
| `setBeyond(leaf, side, on)` | the partial-end toggle on `<` or `>`; turning it off drops that boundary's `ambiguity` |
| `addLeaf(parent, index, span)` / `removeLeaf(leaf)` | adds or removes an interval in written order; a list left with one item stays a list |
| `moveLeaf(leaf, index)` | reorders within its list (written order, and so the LOC-6 envelope) |
| `setOperator('join' \| 'order')` | changes every list node's kind (C4) |
| `toggleLeafStrand(leaf)` | adds or removes a `complement()` directly around that leaf: only its strand flips, its written and evaluation positions stay |
| `toggleFeatureStrand()` | adds or removes the root `complement()`: the reverse complement of the whole feature |
| `siteToSpan` / `spanToSite` | a site given width becomes a span; a span becomes a site only at a valid boundary |
| `setText(text)` | optional raw INSDC entry through `readInsdc`; the CLC Genomics Workbench, Artemis 18.0.0 and UGENE manuals document such a field (editor survey, 2026-10-23) |

The UI shows 1-based inclusive positions and converts at its boundary (#231). Remote leaves and
GenPept bonds stay read-only in the UI, as today. Which of these the UI exposes is the editor
package's decision.

## Project file: format 3 and migration

FMT-14 leaves migration policy to the owner. This is the proposal.

**Format 3** stores each feature's `location` as the tree's JSON, with no `start`, `end`,
`strand`, `segments`, `locationString`, `operator`, `betweenBases`, `writtenOrder`, `remoteParts`,
`_gffPhases`, `_gffPhaseState` or `_gffStrand`. Save writes `format: 3`. Load accepts 2 and 3, and
refuses a higher number with "saved by a newer version of Dunceious" (today's check says
"earlier" for any format other than 2).

**Loading format 2**, per feature:

1. **With `locationString`:** `readInsdc` on it, as today. Its derived views must equal the
   stored fields, with today's legacy recoveries (missing `operator`, site flag, partial flags,
   written order and remote parts come from the text; the legacy remote-prefix case). A conflict
   refuses the project and names the feature and text, as FMT-14 records today.
2. **Without it** (edited and GFF3-built features): `fromLegacyFields` builds the tree from the
   stored parts. Uniform strand: the parts are in written order, inside `complement()` when the
   strand is −1. Per-part strands: the parts are in evaluation order and `writtenOrder` gives the
   written ranks; the nested form is rebuilt with today's `nestedLocation` logic, moved into the
   domain. Remote parts go in at their `index`. Then the derived views must equal the stored
   fields, envelope included; a conflict refuses the project and names the feature.
3. **Inexpressible written order.** A stored `writtenOrder` that no INSDC nesting can express
   (F3; only reachable through hand-made or GFF3 `insdc_written_order` values) is replaced by the
   evaluation order. Sequence and protein do not change; the envelope can. The load log names the
   feature and its old and new envelope. See [Accepted risks](#accepted-risks).
4. **GFF3 provenance:** `gffStartRange`/`gffEndRange` move to the boundary they name (including
   `lostAtOriginSplit` limits, which keep their virtual coordinates); `_gffPhases` move to the
   spans only when `_gffPhaseState` matches the current geometry, the rule GFF3 export applies
   today; `_gffStrand` becomes `gffUnstranded`.
5. The mixed-strand `strand` field is not compared: it was a majority vote (S2).

Load never rewrites the user's file; the original stays on disk until the user saves. A format 3
file cannot be opened by an older Dunceious, which refuses it with its existing message.

## Rewrite order

Each step is one PR into `develop`, with `[CF-Pages-Skip]` in its title, green on the full suite.
Steps 3–8 run expand and contract: the tree is added first, old fields stay as a derived cache
written by one function, readers move over, and step 9 deletes the cache.

1. **Regression corpus** ([below](#regression-corpus)). Cases, hand-derived expectations and the
   oracle scripts, run against the current code. A case that fails today is marked with its
   finding and `it.fails`, so its fix flips it. No production change.
2. **Location core.** `src/domain/bio/location/`: types, checker, `readInsdc`, `printInsdc`,
   derived views, `fromEvaluated` (the canonical builder) and `fromLegacyFields`. Domain only, no
   callers. Tests: the corpus's location cases, Biopython parts, and printing and reading every
   corpus tree plus trees from a small seeded enumerator in the test (no new dependency).
3. **Tree on the feature.** `BioFeature.location` added. GenBank import sets it with `readInsdc`;
   one function, `withDerivedGeometry`, writes the old fields from it. A test fails if any other
   module assigns an old field.
4. **Project format 3** and the format 2 migration.
5. **GenBank and GenPept export** through `printInsdc` and the read-back check (F3, F7, and the
   one-part `order()` decision on the tree).
6. **GFF3** import builder, `insdc_location`, export through `gff3Rows` with the read-back check,
   and attachment. gt 1.6.7 joins the corpus outputs. Findings 28, 31, R6-2, R6-3 and S5 are
   checked here.
7. **Selection and alignment.** `clipTree` and `displayParts` (#307 class, S1, S4).
8. **Readers and editor.** Viewer, details, length text, search staleness, translation and the
   editor's geometry move to the derived views and editor operations. The editor package can then
   build on the operations.
9. **Contract.** Delete the old fields and `withDerivedGeometry`; add a lint rule that forbids
   them; update the living documents.

Steps 5 and 6 can run in parallel after step 4; so can 7 after 3. Every other step needs the one
before it.

## Regression corpus

Each case is one JSON file under `src/domain/bio/location/__tests__/corpus/`:

```jsonc
{
  "id": "I332-undeclared-circular-landmark",
  "source": "#332",
  "frame": { "length": 12, "circular": true, "alphabet": "nucleotide" },
  "input": { "format": "gff3", "text": "…" },        // or genbank, insdc, project
  "steps": ["import", "export:gff3", "import"],      // also select:a-b, align:…, edit:…
  "expect": {
    "location": "join(10..12,1..3)",                 // printInsdc of the tree
    "evaluated": [[9, 12, 1], [0, 3, 1]],
    "envelope": [9, 3],
    "sequence": "ATGAAA", "protein": "MK",
    "notices": ["…"]
  },
  "oracle": "hand"                                    // or biopython-1.88, gt-1.6.7, table2asn-1.29.324, ncbi-fixture
}
```

Expected values are derived by hand from the standards, never from Dunceious's output. Pinned tool
outputs live beside the scripts under `docs/standards/conformance/location-corpus/`. Sources:

- conformance cases J1–J5, W1, W2, O1, P1, S1 and C1–C3;
- every finding in #316: 26–31, R6-1 to R6-4, F1–F3, F5–F7, and S1–S6 above;
- the tests added by PR #331 (row order and origin) and the fixes for #332 (undeclared circular
  landmark) and #307 (transposition partials) when they merge;
- the 13 `table2asn` terminal-stop cases and the NCBI GFF3 fixtures (phiX174 `NC_001422.1`, Arabidopsis chloroplast `NC_000932.1` with rps12);
- the GenBank examples already under test (SCU49845, VMO1, the SARS-CoV-2 orf1ab polyprotein
  with its 31 `order()` sites);
- the #313 review probes (about 40 scripts), each turned into a case with a hand-derived
  expectation. **Where they are is an open question** ([below](#open-questions)).

## Result changes

Results this design changes on purpose. Each is a corpus case and is listed in its PR.

| Change | Why | Step |
|---|---|---|
| Mixed-strand features report strand "mixed", not the majority | S2; Biopython leaves it undefined; the majority vote is invented | 3, 8 |
| A GFF3 feature on a circular landmark with no extended row and no private attribute gets the LOC-6 envelope of its canonical tree, not min/max | C1: one envelope function. For a plus-strand CDS given as two in-bounds rows ranked by `part` across the origin, min/max covers nearly the whole circle; LOC-6 gives the crossing span | 6 |
| GenBank export omits and names a feature whose text does not read back; today it writes it (F7) or falls back silently (F3) | C11 | 5 |
| GFF3 export writes `insdc_location` instead of five private attributes | one decider for the written form | 6 |
| Format 3 projects; a format 2 feature with an inexpressible written order loads with a named envelope change | migration | 4 |

## Findings this design closes

| Finding | How |
|---|---|
| F3 | the tree is the written order; nothing to fall back from |
| F7 | GenPept omission decided by the read-back check |
| R6-4, F1 | the range lives on the boundary; INSDC export names its loss |
| R6-3 | no split rows are stored; FMT-11's export rule decides each limit |
| S1, #307 class | transposition copies nothing |
| S2 | no majority vote |
| S3, S4 | no stored per-part strand cache or phase cache outside the tree |
| Project reopen refusals (#316 problem list) | one stored geometry; nothing to disagree with |

Findings 26 and 27 were fixed by PR #331; #332 and #307 are being fixed on the current model and
their tests join the corpus. Findings 28–31, R6-1, R6-2, F2 and S5 are format or frame rules that
the tree makes easier to state but does not fix by itself; each keeps its own fix, checked by its
corpus case.

## Accepted risks

- **Inexpressible written order on migration:** a format 2 feature with a hand-made or crafted
  `insdc_written_order` loses that order. It needs a value no Dunceious export writes; sequence and
  protein are unchanged; the load log names the envelope change and the original file is untouched.
- **Older apps cannot open format 3:** they refuse with "saved by an earlier version", which
  misnames the cause. The user opens the file in a current version; nothing is lost.
- **Runtime read-back cost:** one parse per exported feature. Records with tens of thousands of
  features export a little slower; the corpus timing case shows how much.

## Open questions

1. **Where are the #313 review probes?** Searched: git history on every branch, `.code/docs/`,
   `.code/keep/` (including `location-model/`, `canonical-correctness/`,
   `gff3-row-order-and-origin/`), `/tmp`, and the PR #313 and #321 bodies and comments (PR #321
   mentions "a 46-case matrix, 22 earlier probes" and probe names such as `fr2-review-bond4`). No
   copy was found. Without them the corpus starts from the cases listed above.
2. **Migration policy (FMT-14).** Approve format 3 with migrate-on-load and refuse-on-conflict, or
   choose another policy. The rest of the design does not depend on it.

## Rejected alternatives

- **Option B** (keep the fields behind one module) and **option C** (fix each defect): rejected
  by the owner on 2026-11-18.
- **Store Biopython's flat evaluated list instead of a tree.** It cannot hold the written order of
  a nested `complement(join(complement(...)))`, which LOC-6's envelope and text round trip need.
  Biopython itself rejects those forms.
- **Store INSDC text as the canonical form.** Text cannot hold NCBI ambiguity ranges, GFF3 phases
  or unstranded GFF3 features, and every reader would re-parse it.
- **A wrap-span leaf (`start > end`).** INSDC writes a crossing as a join (LOC-6), and GFF3 as an
  extended row, which `gff3Rows` derives without a heuristic. A second representation of the same crossing is
  what #316 is about.
- **Keep the GFF3 private attributes as they are.** Five attributes each encode part of the
  written form and are read by separate code; one attribute read by the one reader cannot
  disagree with itself.
- **Canonicalise the whole tree on every strand edit.** Writing Biopython's canonical form after
  a leaf strand change can move a leaf in written order and create a false origin crossing (the
  #241 symptom). Toggling the leaf's own `complement()` changes nothing else.

## Living documents

At step 9, with each earlier step updating what it changes:

- **locations.md:** LOC-1 to LOC-8 cite the tree, the derived views and the read-back rule; LOC-6
  states that GFF3 features use the same envelope function; LOC-4 names where ranges live.
- **formats.md:** FMT-11 replaces the private attribute list with `insdc_location` and the legacy
  readers; FMT-14 records format 3 and the migration.
- **ARCHITECTURE.md:** the location module in `src/domain/bio/location/`.

## Left to the builder

- Exact notice and report wording, within the meanings above.
- The leaf-path type the editor and checker share.
- File layout inside `src/domain/bio/location/`.
- Whether `withDerivedGeometry` in steps 3–8 runs eagerly or on demand, as long as no module but
  it writes an old field.
