import assert from 'node:assert/strict';
import type {AnalysisSegment} from '../src/types.ts';
import {
  ANALYZE_MAX_LOOKAHEAD,
  annotateClauseSyntax,
  getFusedCandidates,
  getStandaloneMorphology,
  scoreMatchCandidate,
  segmentClauseDP,
  type DpMatchInfo,
} from '../src/lib/tibetanAnalysis.ts';
import {applyTibetanGrammarRules} from '../src/lib/tibetanGrammar.ts';
import {applyActibGrammarRules, segmentClauseActib} from '../src/lib/actibRules.ts';
import {
  buildVerbinatorStemIndex,
  formatVerbinatorPreview,
  parseVerbinatorEntry,
} from '../src/lib/verbinator.ts';

function makeSegment(overrides: Partial<AnalysisSegment> & {wylie: string}): AnalysisSegment {
  return {
    text: overrides.wylie,
    tibetan: '',
    isPunctuation: false,
    found: true,
    inRy: true,
    inIw: false,
    in84000: false,
    inTcm: false,
    inVerb: false,
    inDm: false,
    inAll: false,
    ryPreview: '',
    iwPreview: '',
    e84Preview: '',
    tcmPreview: '',
    verbPreview: '',
    dmPreview: '',
    ...overrides,
  };
}

function makeLookup(entries: Record<string, Partial<DpMatchInfo<string>>>) {
  return (candidate: string): DpMatchInfo<string> | null => {
    const key = candidate.toLowerCase();
    const hit = entries[key];
    if (!hit) return null;
    return {
      payload: key,
      matchedWylie: candidate,
      sourceCount: hit.sourceCount ?? 2,
      in84000: hit.in84000 ?? false,
      hasSanskritOrCategory: hit.hasSanskritOrCategory ?? false,
      domainCategory: hit.domainCategory,
      isVerb: hit.isVerb,
    };
  };
}

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`PASS ${name}`);
}

// 1. tibetanAnalysis: fused candidates & standalone morphology
test('getFusedCandidates preserves a-chung and bare stems for apostrophe suffixes', () => {
  const cands = getFusedCandidates("dpa'i");
  assert.ok(cands.some((c) => c.stem === "dpa'" && c.suffix === "'i"));
  assert.ok(cands.some((c) => c.stem === 'dpa' && c.suffix === "'i"));
  assert.equal(getFusedCandidates('kyis').length, 0);
});

test('getStandaloneMorphology tags case particles and fused clitics', () => {
  assert.equal(getStandaloneMorphology('kyis')?.role, 'ergative');
  assert.equal(getStandaloneMorphology("de'i")?.role, 'genitive');
  assert.equal(getStandaloneMorphology("de'o")?.role, 'declarative');
});

// 2. DP segmentation vs ACTIB boundary rules
test('segmentClauseDP avoids swallowing trailing standalone particles', () => {
  const lookup = makeLookup({
    chos: {sourceCount: 4},
    kyi: {sourceCount: 4},
    'chos kyi': {sourceCount: 1},
  });
  const dp = segmentClauseDP(['chos', 'kyi'], lookup, ANALYZE_MAX_LOOKAHEAD);
  assert.deepEqual(
    dp.map((c) => c.surfaceText),
    ['chos', 'kyi']
  );
});

test('segmentClauseActib splits closed-class particles while keeping lexicalized function words', () => {
  const lookup = makeLookup({
    'shin tu': {sourceCount: 4},
    shin: {sourceCount: 2},
    tu: {sourceCount: 3},
    'shes pa': {sourceCount: 2},
    shes: {sourceCount: 3, isVerb: true},
    pa: {sourceCount: 4},
  });
  const lex = segmentClauseActib(['shin', 'tu'], lookup, ANALYZE_MAX_LOOKAHEAD);
  assert.deepEqual(
    lex.map((c) => c.surfaceText),
    ['shin tu']
  );

  const split = segmentClauseActib(['shes', 'pa'], lookup, ANALYZE_MAX_LOOKAHEAD);
  assert.deepEqual(
    split.map((c) => c.surfaceText),
    ['shes', 'pa']
  );
});

test('scoreMatchCandidate soft-demotes 84000-only proper names and boosts single-syllable verbs', () => {
  const personScore = scoreMatchCandidate(2, {
    payload: 'rigs pa',
    matchedWylie: 'rigs pa',
    sourceCount: 1,
    in84000: true,
    hasSanskritOrCategory: true,
    domainCategory: 'person',
  });
  const termScore = scoreMatchCandidate(2, {
    payload: 'rigs pa',
    matchedWylie: 'rigs pa',
    sourceCount: 1,
    in84000: true,
    hasSanskritOrCategory: true,
    domainCategory: 'term',
  });
  assert.ok(personScore < termScore, `expected ${personScore} < ${termScore}`);

  const verbScore = scoreMatchCandidate(1, {
    payload: 'bklags',
    matchedWylie: 'bklags',
    sourceCount: 1,
    in84000: false,
    hasSanskritOrCategory: false,
    isVerb: true,
  });
  const nonVerbScore = scoreMatchCandidate(1, {
    payload: 'bklags',
    matchedWylie: 'bklags',
    sourceCount: 1,
    in84000: false,
    hasSanskritOrCategory: false,
    isVerb: false,
  });
  assert.ok(verbScore > nonVerbScore, `expected ${verbScore} > ${nonVerbScore}`);
});

// 3. tibetanGrammar rules & whitespace normalization regression check
test('applyTibetanGrammarRules normalizes whitespace and detects converb after verb', () => {
  const segs: AnalysisSegment[] = [
    makeSegment({wylie: 'bklags', inVerb: true}),
    makeSegment({
      wylie: '  te  ',
      morphology: {role: 'converb', label: 'Converb', kind: 'particle'},
    }),
    makeSegment({wylie: 'na'}),
    makeSegment({wylie: 'rtogs', inVerb: true}),
  ];
  applyTibetanGrammarRules(segs);
  assert.equal(segs[1].grammarAnalysis?.rule, 'case-converb-after-verb');
  assert.equal(segs[1].grammarAnalysis?.grammaticalFunction, 'converb');
  assert.equal(segs[2].grammarAnalysis?.rule, 'case-converb-after-verb');
  assert.equal(segs[2].grammarAnalysis?.selectedPos, 'particle');
});

// 4. ACTIB grammar rules
test('applyActibGrammarRules handles fused suffixes, de after -d, su after -s, negation, and final boundaries', () => {
  const segs: AnalysisSegment[] = [
    makeSegment({wylie: "bdag'i", fusedSuffix: "'i"}),
    makeSegment({wylie: 'byed', inVerb: true}),
    makeSegment({wylie: 'de'}),
    makeSegment({wylie: 'chos'}),
    makeSegment({wylie: 'su'}),
    makeSegment({wylie: 'ma'}),
    makeSegment({wylie: 'bklags', inVerb: true}),
    makeSegment({wylie: 'so'}),
  ];
  applyActibGrammarRules(segs);
  assert.equal(segs[0].grammarAnalysis?.rule, 'fused-suffix-rule');
  assert.equal(segs[0].grammarAnalysis?.grammaticalFunction, 'genitive particle');
  assert.equal(segs[2].grammarAnalysis?.rule, 'semi-final-de-after-d');
  assert.equal(segs[4].grammarAnalysis?.rule, 'su-after-s');
  assert.equal(segs[5].grammarAnalysis?.rule, 'ma-mi-tense-selection');
  assert.equal(segs[6].grammarAnalysis?.rule, 'negation-verb-context');
  assert.equal(segs[7].sentenceBoundaryAfter, true);
  assert.equal(segs[7].sentenceBoundaryRule, 'finite-verb-final-particle');
});

test('applyActibGrammarRules handles gyis shig imperative and relator nouns', () => {
  const segs: AnalysisSegment[] = [
    makeSegment({wylie: 'chos'}),
    makeSegment({wylie: 'kyi'}),
    makeSegment({wylie: 'phyir'}),
    makeSegment({wylie: 'gyis'}),
    makeSegment({wylie: 'shig'}),
  ];
  applyActibGrammarRules(segs);
  assert.equal(segs[2].grammarAnalysis?.rule, 'relator-noun-genitive-or-spatial-case');
  assert.equal(segs[3].grammarAnalysis?.rule, 'gyis-before-shig');
  assert.equal(segs[4].grammarAnalysis?.rule, 'imperative-particle-context');
});

// 5. Syntax annotation
test('annotateClauseSyntax marks ergative agent, converb verb, and final clause predicate', () => {
  const segs: AnalysisSegment[] = [
    makeSegment({wylie: 'shes rab'}),
    makeSegment({wylie: 'kyis', morphology: getStandaloneMorphology('kyis')}),
    makeSegment({wylie: 'bklags', inVerb: true}),
    makeSegment({wylie: 'te', morphology: getStandaloneMorphology('te')}),
    makeSegment({wylie: '/', tibetan: '།', isPunctuation: true, found: false, inRy: false}),
    makeSegment({wylie: 'chos'}),
    makeSegment({wylie: 'rtogs', inVerb: true}),
  ];
  annotateClauseSyntax(segs);
  assert.equal(segs[0].syntax?.role, 'agent');
  assert.equal(segs[2].syntax?.role, 'converb-verb');
  assert.equal(segs[6].syntax?.role, 'predicate');
});

// 6. Verbinator parsing & stem indexing
test('parseVerbinatorEntry and buildVerbinatorStemIndex index inflected stems cleanly', () => {
  const raw =
    'Present: {klog} KYT.\\nPast: {bklags} KYT.\\nFuture: {bklag} KYT.\\nImperative: {klogs} KYT.\\nVoluntary: KYT.\\nTransitive: DS, TC.\\nSyntax: [Erg. Abs.] (Hackett 2003).\\nMeaning: To read CD, DK. To read aloud DS, TC.';
  const parsed = parseVerbinatorEntry(raw);
  assert.deepEqual(parsed.present, ['klog']);
  assert.deepEqual(parsed.past, ['bklags']);
  assert.deepEqual(parsed.future, ['bklag']);
  assert.deepEqual(parsed.imperative, ['klogs']);
  assert.equal(parsed.transitivity, 'transitive');
  assert.equal(parsed.volition, 'voluntary');
  assert.deepEqual(parsed.syntaxFrames, ['Erg. Abs.']);
  assert.match(formatVerbinatorPreview(raw), /to read/i);

  const index = buildVerbinatorStemIndex([{wylie: 'klog', info: [parsed]}]);
  const past = index.get('bklags');
  assert.ok(past);
  assert.equal(past.lemma, 'klog');
  assert.equal(past.isInflectedStem, true);
  assert.ok(past.tenses.includes('past'));
});

// 7. Express/Worker lookup parity check (both pass isVerb to DP)
test('DP lookup parity handles identical record shapes with isVerb', () => {
  const expressStyleLookup = makeLookup({
    chos: {sourceCount: 4, isVerb: false},
    bklags: {sourceCount: 1, isVerb: true},
    'chos bklags': {sourceCount: 1, isVerb: false},
  });
  const workerStyleLookup = makeLookup({
    chos: {sourceCount: 4, isVerb: false},
    bklags: {sourceCount: 1, isVerb: true},
    'chos bklags': {sourceCount: 1, isVerb: false},
  });
  const input = ['chos', 'bklags'];
  assert.deepEqual(
    segmentClauseDP(input, expressStyleLookup, ANALYZE_MAX_LOOKAHEAD).map((c) => c.surfaceText),
    segmentClauseDP(input, workerStyleLookup, ANALYZE_MAX_LOOKAHEAD).map((c) => c.surfaceText)
  );
  assert.deepEqual(
    segmentClauseActib(input, expressStyleLookup, ANALYZE_MAX_LOOKAHEAD).map((c) => c.surfaceText),
    segmentClauseActib(input, workerStyleLookup, ANALYZE_MAX_LOOKAHEAD).map((c) => c.surfaceText)
  );
});

console.log(`\nAll ${passed} tests passed.`);
