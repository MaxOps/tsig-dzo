// server.ts
import express from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { EwtsConverter } from "tibetan-ewts-converter";

// src/lib/tibetanAnalysis.ts
var ANALYZE_MAX_LOOKAHEAD = 8;
var STANDALONE_MORPHOLOGY = {
  // Genitive ('brel sgra)
  gi: { role: "genitive", label: "Genitive", kind: "particle" },
  kyi: { role: "genitive", label: "Genitive", kind: "particle" },
  gyi: { role: "genitive", label: "Genitive", kind: "particle" },
  yi: { role: "genitive", label: "Genitive", kind: "particle" },
  // Ergative / Instrumental (byed sgra)
  gis: { role: "ergative", label: "Ergative / Inst.", kind: "particle" },
  kyis: { role: "ergative", label: "Ergative / Inst.", kind: "particle" },
  gyis: { role: "ergative", label: "Ergative / Inst.", kind: "particle" },
  yis: { role: "ergative", label: "Ergative / Inst.", kind: "particle" },
  // Locative / Dative / Terminative (la don)
  la: { role: "locative", label: "Locative / Dat.", kind: "particle" },
  tu: { role: "locative", label: "Locative / Dat.", kind: "particle" },
  du: { role: "locative", label: "Locative / Dat.", kind: "particle" },
  ru: { role: "locative", label: "Locative / Dat.", kind: "particle" },
  su: { role: "locative", label: "Locative / Dat.", kind: "particle" },
  // Ablative ('byung khungs)
  nas: { role: "ablative", label: "Ablative", kind: "particle" },
  las: { role: "ablative", label: "Ablative", kind: "particle" },
  // Associative / Comitative
  dang: { role: "associative", label: "Associative", kind: "particle" },
  // Topic marker
  ni: { role: "topic", label: "Topic", kind: "particle" },
  // Additive / Concessive (rgyan sdud)
  kyang: { role: "additive", label: "Additive / Even", kind: "particle" },
  yang: { role: "additive", label: "Additive / Even", kind: "particle" },
  // Alternative / Interrogative ('byed sdud)
  gam: { role: "alternative", label: "Or / Question", kind: "particle" },
  ngam: { role: "alternative", label: "Or / Question", kind: "particle" },
  dam: { role: "alternative", label: "Or / Question", kind: "particle" },
  nam: { role: "alternative", label: "Or / Question", kind: "particle" },
  bam: { role: "alternative", label: "Or / Question", kind: "particle" },
  mam: { role: "alternative", label: "Or / Question", kind: "particle" },
  ram: { role: "alternative", label: "Or / Question", kind: "particle" },
  lam: { role: "alternative", label: "Or / Question", kind: "particle" },
  sam: { role: "alternative", label: "Or / Question", kind: "particle" },
  tam: { role: "alternative", label: "Or / Question", kind: "particle" },
  // Sentence-final declarative (slar bsdu) — omitting ambiguous nouns (ro, lo, mo, so)
  go: { role: "declarative", label: "Final particle", kind: "particle" },
  ngo: { role: "declarative", label: "Final particle", kind: "particle" },
  do: { role: "declarative", label: "Final particle", kind: "particle" },
  no: { role: "declarative", label: "Final particle", kind: "particle" },
  bo: { role: "declarative", label: "Final particle", kind: "particle" },
  to: { role: "declarative", label: "Final particle", kind: "particle" },
  // Converbs / Continuatives (lhag bcas & simultaneous) — omitting demonstrative 'de'
  ste: { role: "converb", label: "Converb", kind: "particle" },
  te: { role: "converb", label: "Converb", kind: "particle" },
  cing: { role: "converb", label: "Converb", kind: "particle" },
  zhing: { role: "converb", label: "Converb", kind: "particle" },
  shing: { role: "converb", label: "Converb", kind: "particle" },
  // Negation
  med: { role: "negation", label: "Negation", kind: "negation" },
  min: { role: "negation", label: "Negation", kind: "negation" },
  // Nominalizers (when standalone after a verb / clause)
  pa: { role: "nominalizer", label: "Nominalizer", kind: "nominalizer" },
  ba: { role: "nominalizer", label: "Nominalizer", kind: "nominalizer" },
  po: { role: "nominalizer", label: "Nominalizer", kind: "nominalizer" }
};
var FUSED_SUFFIX_RULES = [
  {
    suffix: "'ang",
    allowAChungStem: true,
    morphology: { role: "additive", label: "Additive / Even", kind: "fused", suffix: "'ang" }
  },
  {
    suffix: "'am",
    allowAChungStem: true,
    morphology: { role: "alternative", label: "Or / Question", kind: "fused", suffix: "'am" }
  },
  {
    suffix: "'is",
    allowAChungStem: true,
    morphology: { role: "ergative", label: "Ergative / Inst.", kind: "fused", suffix: "'is" }
  },
  {
    suffix: "'i",
    allowAChungStem: true,
    morphology: { role: "genitive", label: "Genitive", kind: "fused", suffix: "'i" }
  },
  {
    suffix: "'o",
    allowAChungStem: true,
    morphology: { role: "declarative", label: "Final particle", kind: "fused", suffix: "'o" }
  },
  {
    suffix: "s",
    allowAChungStem: false,
    morphology: { role: "ergative", label: "Ergative / Inst.", kind: "fused", suffix: "s" }
  },
  {
    suffix: "r",
    allowAChungStem: false,
    morphology: { role: "locative", label: "Locative / Dat.", kind: "fused", suffix: "r" }
  }
];
var APOSTROPHE_FUSED_SUFFIXES = new Set(
  FUSED_SUFFIX_RULES.filter((r) => r.allowAChungStem).map((r) => r.suffix)
);
var TRAILING_STANDALONE_PARTICLES = /* @__PURE__ */ new Set([
  "gi",
  "kyi",
  "gyi",
  "yi",
  "gis",
  "kyis",
  "gyis",
  "yis",
  "la",
  "na",
  "nas",
  "las",
  "ni",
  "ro",
  "lo"
]);
function hasTrailingApostropheFusedSuffix(text) {
  const lower = text.trim().toLowerCase();
  for (const suffix of APOSTROPHE_FUSED_SUFFIXES) {
    if (lower.endsWith(suffix)) return true;
  }
  return false;
}
var VOWEL_END_RE = /[aeiou]$/i;
var HAS_CONSONANT_RE = /[bcdfghjklmnpqrstvwxyz']/i;
function getFusedCandidates(phrase) {
  const trimmed = phrase.trim();
  if (!trimmed) return [];
  const lastSpace = trimmed.lastIndexOf(" ");
  const prefix = lastSpace === -1 ? "" : trimmed.slice(0, lastSpace + 1);
  const lastSyl = lastSpace === -1 ? trimmed : trimmed.slice(lastSpace + 1);
  const lastLower = lastSyl.toLowerCase();
  if (STANDALONE_MORPHOLOGY[lastLower]?.kind === "particle") return [];
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const rule of FUSED_SUFFIX_RULES) {
    if (!lastLower.endsWith(rule.suffix)) continue;
    const rawStem = lastSyl.slice(0, lastSyl.length - rule.suffix.length);
    if (rawStem.length < 2) continue;
    if (!VOWEL_END_RE.test(rawStem) || !HAS_CONSONANT_RE.test(rawStem)) continue;
    const stems = [];
    if (rule.allowAChungStem) {
      stems.push(`${rawStem}'`, rawStem);
    } else {
      stems.push(rawStem);
    }
    for (const s of stems) {
      const fullStem = `${prefix}${s}`;
      const key = `${fullStem.toLowerCase()}::${rule.suffix}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        stem: fullStem,
        suffix: rule.suffix,
        morphology: rule.morphology
      });
    }
  }
  return out;
}
function getStandaloneMorphology(wylie) {
  const cleaned = wylie.trim().toLowerCase();
  if (!cleaned || cleaned.includes(" ")) return void 0;
  const direct = STANDALONE_MORPHOLOGY[cleaned];
  if (direct) return direct;
  for (const rule of FUSED_SUFFIX_RULES) {
    if (!rule.allowAChungStem) continue;
    if (!cleaned.endsWith(rule.suffix)) continue;
    const rawStem = cleaned.slice(0, cleaned.length - rule.suffix.length);
    if (rawStem.length >= 2 && VOWEL_END_RE.test(rawStem) && HAS_CONSONANT_RE.test(rawStem)) {
      return rule.morphology;
    }
  }
  return void 0;
}
function scoreMatchCandidate(len, match) {
  let score = len === 1 ? 12 : 12 + len * len * 24 + (len - 1) * 16;
  score += Math.min(4, match.sourceCount) * 5;
  if (len === 1 && match.isVerb) {
    score += 20;
  }
  if (match.in84000) {
    score += 14;
    if (match.hasSanskritOrCategory) {
      score += 6;
    }
  }
  if (len === 1 && !match.fusedSuffix && getStandaloneMorphology(match.matchedWylie)) {
    score += 8;
  }
  if (match.fusedSuffix) {
    if (!APOSTROPHE_FUSED_SUFFIXES.has(match.fusedSuffix)) {
      score -= 18;
    }
  } else if (hasTrailingApostropheFusedSuffix(match.matchedWylie)) {
    score -= 40;
  }
  if (len >= 2 && match.sourceCount === 1 && !match.in84000) {
    score -= 40;
  }
  if (match.in84000 && match.sourceCount === 1 && match.domainCategory && match.domainCategory !== "term") {
    score -= 55;
  }
  if (len >= 2 && !match.fusedSuffix) {
    const lower = match.matchedWylie.trim().toLowerCase();
    const lastSpace = lower.lastIndexOf(" ");
    const lastSyl = lastSpace === -1 ? lower : lower.slice(lastSpace + 1);
    if (TRAILING_STANDALONE_PARTICLES.has(lastSyl)) {
      score -= 80;
    }
  }
  return score;
}
function segmentClauseDP(syllables, lookupExact, maxLookahead = ANALYZE_MAX_LOOKAHEAD) {
  const n = syllables.length;
  if (n === 0) return [];
  const dp = new Array(n + 1).fill(-Infinity);
  const choiceAt = new Array(n).fill(null);
  dp[n] = 0;
  for (let i = n - 1; i >= 0; i--) {
    const maxLen = Math.min(maxLookahead, n - i);
    for (let len = maxLen; len >= 1; len--) {
      const surfaceText = syllables.slice(i, i + len).join(" ");
      const exactMatch = lookupExact(surfaceText);
      if (exactMatch) {
        const precedingParticle = i > 0 ? getStandaloneMorphology(syllables[i - 1]) : void 0;
        const finalSyllableMatch = len > 1 ? lookupExact(syllables[i + len - 1]) : null;
        const phraseVerbPenalty = len > 1 && precedingParticle?.role === "ergative" && finalSyllableMatch?.isVerb && !exactMatch.isVerb ? 100 : 0;
        const candidateScore = scoreMatchCandidate(len, exactMatch) - phraseVerbPenalty + dp[i + len];
        if (candidateScore > dp[i]) {
          dp[i] = candidateScore;
          choiceAt[i] = {
            start: i,
            end: i + len,
            surfaceText,
            match: exactMatch
          };
        }
      }
      if (!exactMatch || hasTrailingApostropheFusedSuffix(surfaceText)) {
        const fusedList = getFusedCandidates(surfaceText);
        for (const fused of fusedList) {
          if (exactMatch && !APOSTROPHE_FUSED_SUFFIXES.has(fused.suffix)) continue;
          const stemMatch = lookupExact(fused.stem);
          if (!stemMatch) continue;
          const enriched = {
            ...stemMatch,
            fusedSuffix: fused.suffix,
            morphology: fused.morphology
          };
          const candidateScore = scoreMatchCandidate(len, enriched) + dp[i + len];
          if (candidateScore > dp[i]) {
            dp[i] = candidateScore;
            choiceAt[i] = {
              start: i,
              end: i + len,
              surfaceText,
              match: enriched
            };
          }
        }
      }
    }
    const single = syllables[i];
    const particleMorph = getStandaloneMorphology(single);
    const fallbackScore = (particleMorph ? 2 : -25) + dp[i + 1];
    if (choiceAt[i] === null || fallbackScore > dp[i]) {
      dp[i] = fallbackScore;
      choiceAt[i] = {
        start: i,
        end: i + 1,
        surfaceText: single,
        match: null,
        fallbackMorphology: particleMorph
      };
    }
  }
  const result = [];
  let cursor = 0;
  while (cursor < n) {
    const step = choiceAt[cursor];
    if (!step) break;
    result.push(step);
    cursor = step.end;
  }
  return result;
}
var TRAILING_COMPOUND_ROLE_MAP = {
  gi: { role: "modifier", label: "Modifier" },
  kyi: { role: "modifier", label: "Modifier" },
  gyi: { role: "modifier", label: "Modifier" },
  yi: { role: "modifier", label: "Modifier" },
  gis: { role: "agent", label: "Agent / Means" },
  kyis: { role: "agent", label: "Agent / Means" },
  gyis: { role: "agent", label: "Agent / Means" },
  yis: { role: "agent", label: "Agent / Means" },
  la: { role: "oblique", label: "Object / Loc." },
  tu: { role: "oblique", label: "Object / Loc." },
  du: { role: "oblique", label: "Object / Loc." },
  ru: { role: "oblique", label: "Object / Loc." },
  su: { role: "oblique", label: "Object / Loc." },
  nas: { role: "source", label: "Source / From" },
  las: { role: "source", label: "Source / From" },
  ni: { role: "topic", label: "Topic" }
};
function isStandaloneParticleSegment(seg) {
  if (seg.isPunctuation) return false;
  if (seg.fusedSuffix) return false;
  if (seg.wylie.includes(" ")) return false;
  return Boolean(seg.morphology && seg.morphology.kind === "particle");
}
function getTrailingCompoundHint(seg) {
  if (!seg.wylie.includes(" ") || seg.fusedSuffix) return void 0;
  const parts = seg.wylie.trim().toLowerCase().split(/\s+/);
  if (parts.length < 2) return void 0;
  const last = parts[parts.length - 1];
  const hit = TRAILING_COMPOUND_ROLE_MAP[last];
  if (!hit) return void 0;
  return { role: hit.role, label: hit.label, confidence: "likely" };
}
function annotateSingleClause(clause) {
  if (clause.length === 0) return;
  const findPrevContent = (idx) => {
    for (let j = idx - 1; j >= 0; j--) {
      const candidate = clause[j];
      if (isStandaloneParticleSegment(candidate)) continue;
      if (candidate.morphology?.kind === "negation") continue;
      return candidate;
    }
    return null;
  };
  for (const seg of clause) {
    if (seg.syntax || isStandaloneParticleSegment(seg)) continue;
    if (seg.fusedSuffix && seg.morphology) {
      switch (seg.morphology.role) {
        case "genitive":
          seg.syntax = { role: "modifier", label: "Modifier", confidence: "high" };
          break;
        case "ergative":
          seg.syntax = { role: "agent", label: "Agent / Means", confidence: "high" };
          break;
        case "locative":
          seg.syntax = { role: "oblique", label: "Object / Loc.", confidence: "likely" };
          break;
        case "declarative":
          seg.syntax = { role: "predicate", label: "Predicate", confidence: "likely" };
          break;
        default:
          break;
      }
      continue;
    }
    const trailingHint = getTrailingCompoundHint(seg);
    if (trailingHint) {
      seg.syntax = trailingHint;
    }
  }
  for (let i = 0; i < clause.length; i++) {
    const seg = clause[i];
    if (!isStandaloneParticleSegment(seg) || !seg.morphology) continue;
    const head = findPrevContent(i);
    if (!head || head.syntax) continue;
    switch (seg.morphology.role) {
      case "topic":
        head.syntax = { role: "topic", label: "Topic", confidence: "high" };
        break;
      case "genitive":
        head.syntax = { role: "modifier", label: "Modifier", confidence: "high" };
        break;
      case "ergative":
        head.syntax = { role: "agent", label: "Agent / Means", confidence: "high" };
        break;
      case "locative":
        head.syntax = { role: "oblique", label: "Object / Loc.", confidence: "likely" };
        break;
      case "ablative":
        head.syntax = {
          role: "source",
          label: "Source / From",
          confidence: seg.isDomainTerm ? "tentative" : "likely"
        };
        break;
      case "associative":
        head.syntax = { role: "coordinated", label: "With / And", confidence: "likely" };
        break;
      case "converb":
        head.syntax = {
          role: "converb-verb",
          label: "Clause verb",
          confidence: head.verbInfo ? "high" : "likely"
        };
        break;
      case "declarative":
        head.syntax = {
          role: "predicate",
          label: "Predicate",
          confidence: head.verbInfo ? "high" : "likely"
        };
        break;
      default:
        break;
    }
  }
  const contentIndices = [];
  for (let i = 0; i < clause.length; i++) {
    const seg = clause[i];
    if (isStandaloneParticleSegment(seg)) continue;
    contentIndices.push(i);
  }
  if (contentIndices.length >= 2) {
    const lastIdx = contentIndices[contentIndices.length - 1];
    const lastSeg = clause[lastIdx];
    const hasPredicateAlready = clause.some(
      (s) => s.syntax?.role === "predicate" || s.syntax?.role === "converb-verb"
    );
    if (!hasPredicateAlready && !lastSeg.syntax && lastSeg.morphology?.kind !== "negation") {
      const prev = lastIdx > 0 ? clause[lastIdx - 1] : null;
      const precededByNegation = prev?.morphology?.kind === "negation";
      const isKnownVerb = Boolean(lastSeg.verbInfo);
      lastSeg.syntax = {
        role: "predicate",
        label: "Predicate",
        confidence: isKnownVerb ? precededByNegation ? "high" : "likely" : precededByNegation ? "likely" : "tentative"
      };
    }
    const agentIdx = clause.findIndex((s) => s.syntax?.role === "agent");
    const predIdx = clause.findIndex((s) => s.syntax?.role === "predicate");
    const predVerb = predIdx !== -1 ? clause[predIdx].verbInfo : void 0;
    const isExplicitlyIntransitive = predVerb?.transitivity === "intransitive" && !predVerb.syntaxFrames.some((f) => /erg/i.test(f));
    if (agentIdx !== -1 && predIdx !== -1 && agentIdx < predIdx && !isExplicitlyIntransitive) {
      const isConfirmedTransitive = predVerb?.transitivity === "transitive" || predVerb?.transitivity === "both" || Boolean(predVerb?.syntaxFrames.some((f) => /erg/i.test(f)));
      for (let k = agentIdx + 1; k < predIdx; k++) {
        const mid = clause[k];
        if (isStandaloneParticleSegment(mid)) continue;
        if (mid.syntax || mid.morphology?.kind === "negation" || mid.morphology?.kind === "nominalizer") {
          continue;
        }
        const nextIsGenitiveMod = k + 1 < predIdx && clause[k + 1].morphology?.role === "genitive";
        if (nextIsGenitiveMod) continue;
        mid.syntax = {
          role: "object",
          label: "Object",
          confidence: isConfirmedTransitive ? "likely" : "tentative"
        };
        break;
      }
    }
  }
}
function annotateClauseSyntax(segments) {
  let clause = [];
  for (const seg of segments) {
    if (seg.isPunctuation) {
      if (clause.length > 0) {
        annotateSingleClause(clause);
        clause = [];
      }
      continue;
    }
    clause.push(seg);
  }
  if (clause.length > 0) {
    annotateSingleClause(clause);
  }
}

// src/lib/tibetanGrammar.ts
var PRONOUNS = /* @__PURE__ */ new Set([
  "nga",
  "nged",
  "khyed",
  "khyod",
  "khong",
  "de",
  "di",
  "'di",
  "'dis",
  "'di la",
  "de la",
  "rang",
  "rang nyid",
  "tshos",
  "kho",
  "mo"
]);
var NEGATION_WORDS = /* @__PURE__ */ new Set(["mi", "ma", "med", "min"]);
var ADVERBS = /* @__PURE__ */ new Set([
  "shin",
  "rab",
  "mang",
  "shin tu",
  "yang",
  "cing",
  "thag",
  "nges par"
]);
var CASE_CONVERB_MORPHEMES = /* @__PURE__ */ new Set([
  "na",
  "nas",
  "las",
  "te",
  "ste",
  "zhing",
  "shing",
  "cing",
  "rung",
  "kyin",
  "pas"
]);
var CONVERB_MORPHOLOGY = {
  role: "converb",
  label: "Converb",
  kind: "particle"
};
function keyOf(segment) {
  return segment.wylie.trim().toLowerCase().replace(/\s+/g, " ");
}
function isContent(segment) {
  return !segment.isPunctuation && segment.morphology?.kind !== "negation" && segment.morphology?.kind !== "particle" && segment.morphology?.kind !== "nominalizer";
}
function inferPos(segment) {
  const key = keyOf(segment);
  if (segment.verbInfo || segment.inVerb) return ["verb"];
  if (NEGATION_WORDS.has(key) || segment.morphology?.kind === "negation") return ["negation"];
  if (segment.morphology?.kind === "nominalizer") return ["nominalizer"];
  if (PRONOUNS.has(key)) return ["pronoun"];
  if (segment.morphology?.kind === "particle") return ["particle"];
  if (ADVERBS.has(key)) return ["adverb"];
  if (segment.found) return ["noun", "verb"];
  return ["unknown"];
}
function previousContent(clause, index) {
  for (let cursor = index - 1; cursor >= 0; cursor--) {
    if (isContent(clause[cursor])) return clause[cursor];
  }
  return void 0;
}
function applyTibetanGrammarRules(segments) {
  let clause = [];
  const analyzeClause = (items) => {
    for (const segment of items) {
      segment.posCandidates = inferPos(segment);
      segment.grammarAnalysis = {
        posCandidates: [...segment.posCandidates],
        ...segment.posCandidates.length === 1 ? { selectedPos: segment.posCandidates[0] } : {}
      };
    }
    for (let index = 0; index < items.length; index++) {
      const segment = items[index];
      const key = keyOf(segment);
      if (!CASE_CONVERB_MORPHEMES.has(key)) continue;
      const previous = previousContent(items, index);
      if (!previous) continue;
      const previousIsVerb = Boolean(previous.verbInfo || previous.inVerb);
      if (!previousIsVerb) continue;
      segment.morphology = { ...CONVERB_MORPHOLOGY };
      segment.posCandidates = ["particle"];
      segment.grammarAnalysis = {
        posCandidates: ["particle"],
        selectedPos: "particle",
        grammaticalFunction: "converb",
        rule: "case-converb-after-verb",
        confidence: "likely"
      };
    }
    for (const segment of items) {
      if (segment.grammarAnalysis?.rule || !segment.morphology) continue;
      const role = segment.morphology.role;
      segment.grammarAnalysis = {
        posCandidates: segment.posCandidates ?? inferPos(segment),
        ...segment.posCandidates?.length === 1 ? { selectedPos: segment.posCandidates[0] } : {},
        grammaticalFunction: role,
        rule: "lexical-morphology-default",
        confidence: "tentative"
      };
    }
  };
  for (const segment of segments) {
    if (segment.isPunctuation) {
      analyzeClause(clause);
      clause = [];
    } else {
      clause.push(segment);
    }
  }
  analyzeClause(clause);
}

// src/lib/actibRules.ts
var norm = (value) => (value ?? "").trim().toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ");
var CASE_PARTICLES = /* @__PURE__ */ new Set([
  "kyi",
  "gyi",
  "gi",
  "yi",
  "'i",
  "kyis",
  "gyis",
  "gis",
  "yis",
  "s",
  "la",
  "na",
  "nas",
  "las",
  "du",
  "tu",
  "su",
  "ru",
  "r",
  "dang"
]);
var CONVERB_FORMS = /* @__PURE__ */ new Set([
  "kyi",
  "gyi",
  "gi",
  "yi",
  "'i",
  "kyis",
  "gyis",
  "gis",
  "yis",
  "s",
  "la",
  "na",
  "nas",
  "las",
  "du",
  "tu",
  "su",
  "ru",
  "r",
  "dang",
  "te",
  "ste",
  "de",
  "zhing",
  "cing",
  "shing",
  "rung",
  "kyin",
  "gyin",
  "gin",
  "pas",
  "bas"
]);
var CLOSED_CLASS_BOUNDARIES = /* @__PURE__ */ new Set([
  ...CASE_PARTICLES,
  "ni",
  "kyang",
  "yang",
  "'ang",
  "'am",
  "'o",
  "ces",
  "zhes",
  "shes",
  "shog",
  "ma",
  "mi",
  "med",
  "min",
  "pa",
  "ba",
  "mkhan",
  "tshul",
  "sa",
  "rgyu",
  "thabs",
  "lugs",
  "rnams",
  "dag",
  "tsho",
  "nyid",
  "kho",
  "tsam",
  "cig",
  "shig",
  "zhig",
  "te",
  "ste",
  "de",
  "zhing",
  "cing",
  "shing",
  "rung",
  "kyin",
  "gyin",
  "gin",
  "pas",
  "bas",
  "sam",
  "nam",
  "dam",
  "gam",
  "ngam",
  "tam",
  "ram",
  "lam",
  "bam",
  "mam",
  "so",
  "to",
  "do",
  "no",
  "ngo",
  "ro",
  "lo",
  "go",
  "bo",
  "mo"
]);
var LEXICALIZED_FUNCTION_WORDS = /* @__PURE__ */ new Set([
  "rab tu",
  "shin tu",
  "cung zad",
  "cung zad tsam",
  "ha cang",
  "de nas",
  "des na",
  "de bas na",
  "de lta bas na",
  "de bzhin du",
  "gal te",
  "gal te na",
  "'o na",
  "'on kyang",
  "'on te",
  "lta bu",
  "lta bar",
  "ji srid",
  "ci srid",
  "ji snyed",
  "ga re",
  "la la",
  "so so",
  "re re",
  "gnyi ga",
  "thams cad",
  "kho na"
]);
function segmentClauseActib(syllables, lookupExact, maxLookahead = ANALYZE_MAX_LOOKAHEAD) {
  const ruleAwareLookup = (candidate) => {
    const key = norm(candidate);
    if (LEXICALIZED_FUNCTION_WORDS.has(key)) return lookupExact(candidate);
    const parts = key.split(" ");
    if (parts.length > 1 && parts.some(
      (part, index) => index > 0 && CLOSED_CLASS_BOUNDARIES.has(part)
    )) {
      return null;
    }
    return lookupExact(candidate);
  };
  return segmentClauseDP(syllables, ruleAwareLookup, maxLookahead);
}
var PRONOUNS2 = /* @__PURE__ */ new Set([
  "nga",
  "nged",
  "khyod",
  "khyed",
  "khyed cag",
  "bdag cag",
  "kho",
  "kho bo",
  "kho mo",
  "khong",
  "mo",
  "rang",
  "rang nyid",
  "su",
  "gang",
  "ci",
  "ji",
  "nam",
  "ga",
  "ga re",
  "ji srid",
  "ci srid",
  "ji snyed",
  "la la",
  "so so",
  "re re",
  "gnyi ga"
]);
var NEGATION = /* @__PURE__ */ new Set(["ma", "mi", "med", "min"]);
var PLURAL_MARKERS = /* @__PURE__ */ new Set(["rnams", "dag", "tsho"]);
var EMPHASIS_MARKERS = /* @__PURE__ */ new Set(["nyid", "kho na"]);
var QUANTIFIERS = /* @__PURE__ */ new Set([
  "kun",
  "thams cad",
  "gzhan",
  "re",
  "re re",
  "sha stag",
  "kha",
  "mang po",
  "spyi",
  "cung zad",
  "du ma",
  "shas",
  "mtha' dag",
  "sna tshogs",
  "'ga'",
  "la la",
  "so so"
]);
var LIMITING_DETERMINERS = /* @__PURE__ */ new Set(["tsam", "snyed", "tsam pa"]);
var NOMINALIZERS = /* @__PURE__ */ new Set(["pa", "ba", "mkhan", "tshul", "sa", "rgyu", "thabs", "lugs"]);
var ADVERBS2 = /* @__PURE__ */ new Set([
  "rab",
  "shin",
  "ches",
  "cung",
  "cung zad",
  "rab tu",
  "shin tu",
  "de nas",
  "des na",
  "de bas na",
  "de lta bas na",
  "de bzhin du",
  "sngon",
  "phyis",
  "deng",
  "da",
  "da lta",
  "da ltar",
  "da ltar na",
  "da dung",
  "ding sang",
  "de ring",
  "yan chad",
  "man chad",
  "phyin chad",
  "tshun chad",
  "sngon chad",
  "slan chad",
  "phan chad",
  "phan cad",
  "phan tshun",
  "yan",
  "tshun",
  "slar",
  "'o na",
  "gal te",
  "'on kyang",
  "'on te",
  "yongs su",
  "rjes su",
  "mthar thug"
]);
var RELATOR_NOUNS = {
  phyir: "for the sake of; because of",
  phyi: "after; outside",
  bzhin: "in accordance with; like",
  tshe: "at the time when",
  dus: "at the time of",
  nang: "inside; within",
  rjes: "after",
  drung: "in the presence of; before",
  "'og": "under; below",
  steng: "on; above",
  ched: "for the sake of",
  skabs: "on the occasion of; when",
  "mtha'": "the end or limit of",
  sgo: "by way of; by means of",
  don: "for the purpose of",
  ngang: "in the state of; while",
  bar: "between; until",
  lta: "like; as",
  "lta bu": "like; such as",
  skad: "the words of; introduces speech",
  "'dra": "like",
  slad: "for the sake of; after",
  phyogs: "the side or direction of",
  sgang: "on top of",
  thog: "on; at the point of",
  gong: "above; before",
  mdun: "in front of",
  rgyab: "behind",
  khrod: "among; amidst",
  dkyil: "in the middle of",
  dbus: "in the centre of",
  mjug: "at the end of",
  thad: "concerning; opposite",
  gan: "near",
  sngon: "before",
  "'phral": "immediately after",
  mgo: "at the head of",
  rtsa: "at the foot of; near",
  logs: "at the side of"
};
var SPECIAL_VERBS = {
  yin: "copula: is; am; are",
  yod: "existential: there is; exists; has",
  "'dug": "existential: is; exists",
  med: "negative existential: there is not",
  min: "negative copula: is not",
  lags: "honorific copula: is",
  mchis: "humble existential: exists",
  "gda'": "existential: to be; to be there",
  red: "copula: is",
  dgos: "modal: must; need to",
  srid: "modal: may; be possible",
  chog: "modal: may; be permitted; be enough",
  thub: "modal: can; be able",
  nus: "modal: can; be able (after a verb)",
  shes: "know; understand; know how to (context-dependent)",
  byed: "do; make (present stem)",
  byas: "do; make (past stem)",
  bya: "do; make (future stem)",
  byos: "do; make (imperative stem)",
  bgyid: "humble verb: do",
  bgyis: "humble verb: do (past stem)",
  "'gro": "go",
  song: "go (past stem)",
  phyin: "go (past stem)",
  "'gyur": "become",
  gyur: "become (past stem)",
  sgyur: "change; transform",
  "'byung": "arise; occur",
  byung: "arise; occur (past stem)",
  "'ong": "come",
  "'ongs": "come (past stem)",
  "dka'": "be difficult; hard to do",
  ran: "be proper; be due",
  grags: "be known as; be famed",
  bzhag: "place; set; establish (past stem)",
  phod: "dare; be able to bear",
  "'phod": "dare; be able to bear",
  myangs: "experience; taste (past stem)",
  myang: "experience; taste (future stem)",
  yong: "come; will (auxiliary)",
  mdzad: "honorific do; perform",
  "'dod": "wish; want",
  myong: "experience; taste"
};
var GENITIVE = /* @__PURE__ */ new Set(["kyi", "gyi", "gi", "yi", "'i"]);
var SPATIAL_CASE = /* @__PURE__ */ new Set(["la", "na", "nas", "du", "tu", "su", "ru", "r", "las"]);
var QUESTION_PARTICLES = /* @__PURE__ */ new Set(["'am", "sam", "nam", "dam", "gam", "ngam", "tam", "ram", "lam", "bam", "mam"]);
var FINAL_PARTICLES = /* @__PURE__ */ new Set(["'o", "so", "to", "do", "no", "ngo", "ro", "lo", "go", "bo", "mo"]);
var IMPERATIVE_PARTICLES = /* @__PURE__ */ new Set(["shig", "cig", "zhig"]);
var FOCUS_PARTICLES = /* @__PURE__ */ new Set(["kyang", "yang", "'ang", "cang"]);
var QUOTATIVES = /* @__PURE__ */ new Set(["ces", "zhes", "ce", "zhe", "she"]);
var DEMONSTRATIVE_FUSED = {
  "'dir": "'di + r: here; in this",
  der: "de + r: there; to that",
  "'dis": "'di + s: by this",
  des: "de + s: by that",
  "'di'i": "'di + 'i: of this",
  "de'i": "de + 'i: of that"
};
function inferPos2(segment) {
  const key = norm(segment.wylie);
  if (segment.verbInfo || segment.inVerb || SPECIAL_VERBS[key]) return ["verb"];
  if (NEGATION.has(key)) return ["negation"];
  if (NOMINALIZERS.has(key) || segment.morphology?.kind === "nominalizer") return ["nominalizer"];
  if (PRONOUNS2.has(key)) return ["pronoun"];
  if (ADVERBS2.has(key)) return ["adverb"];
  if (CLOSED_CLASS_BOUNDARIES.has(key) || segment.morphology?.kind === "particle") return ["particle"];
  if (segment.found) return ["noun", "verb"];
  return ["unknown"];
}
function setAnalysis(segment, posCandidates, grammaticalFunction, rule, confidence = "tentative") {
  segment.posCandidates = posCandidates;
  segment.grammarAnalysis = {
    posCandidates: [...posCandidates],
    ...posCandidates.length === 1 ? { selectedPos: posCandidates[0] } : {},
    ...grammaticalFunction ? { grammaticalFunction } : {},
    ...rule ? { rule } : {},
    confidence
  };
}
function contentBefore(items, index) {
  for (let i = index - 1; i >= 0; i--) {
    const item = items[i];
    const pos = item.posCandidates?.[0];
    if (item.isPunctuation || pos === "particle" || pos === "negation") continue;
    return item;
  }
  return void 0;
}
function isVerb(segment) {
  return Boolean(segment && (segment.verbInfo || segment.inVerb || segment.grammarAnalysis?.selectedPos === "verb" || segment.posCandidates?.length === 1 && segment.posCandidates[0] === "verb"));
}
function applyActibGrammarRules(segments) {
  const clauses = [];
  let current = [];
  for (const segment of segments) {
    if (segment.isPunctuation) {
      if (current.length) clauses.push(current);
      current = [];
    } else current.push(segment);
  }
  if (current.length) clauses.push(current);
  for (const clause of clauses) {
    for (const segment of clause) {
      const pos = inferPos2(segment);
      setAnalysis(segment, pos);
    }
    for (let index = 0; index < clause.length; index++) {
      const segment = clause[index];
      const key = norm(segment.wylie);
      const prev = contentBefore(clause, index);
      const immediatePrevKey = norm(clause[index - 1]?.wylie);
      const immediateNextKey = norm(clause[index + 1]?.wylie);
      const prevIsVerb = isVerb(prev);
      if (segment.fusedSuffix) {
        const suffix = norm(segment.fusedSuffix);
        const fusedFunction = suffix === "'i" ? "genitive particle" : suffix === "'is" || suffix === "s" ? "agentive particle" : suffix === "r" ? "terminative particle" : suffix === "'o" ? "sentence-final particle" : suffix === "'am" ? "question particle" : suffix === "'ang" ? "additive or concessive particle" : "fused grammatical particle";
        setAnalysis(segment, ["particle"], fusedFunction, "fused-suffix-rule", "high");
        continue;
      }
      if (DEMONSTRATIVE_FUSED[key]) {
        setAnalysis(segment, ["particle"], DEMONSTRATIVE_FUSED[key], "fused-demonstrative-case", "high");
        continue;
      }
      if (key === "de" || key === "'di") {
        if (key === "de" && immediatePrevKey.endsWith("d")) {
          setAnalysis(segment, ["particle"], "semi-final connector: and; having done", "semi-final-de-after-d", "likely");
        } else {
          setAnalysis(segment, ["pronoun"], "demonstrative: this; that", "demonstrative-context", "likely");
        }
        continue;
      }
      if (key === "su") {
        const prevSurface = norm(clause[index - 1]?.wylie);
        if (prevSurface.endsWith("s")) {
          setAnalysis(segment, ["particle"], "terminative particle: to; into; as", "su-after-s", "likely");
        } else {
          setAnalysis(segment, ["pronoun"], "interrogative pronoun: who", "su-not-after-s", "likely");
        }
        continue;
      }
      if (key === "gyis" && immediateNextKey === "shig") {
        setAnalysis(segment, ["verb"], "imperative form of bgyid", "gyis-before-shig", "high");
        continue;
      }
      if (CONVERB_FORMS.has(key)) {
        if (prevIsVerb) {
          setAnalysis(segment, ["particle"], "converb: links a verbal predicate to the following clause", "case-converb-after-verb", "likely");
        } else {
          const role = GENITIVE.has(key) ? "genitive particle" : key === "la" ? "allative particle" : key === "na" ? "locative particle" : key === "nas" ? "elative particle" : key === "las" ? "ablative particle" : key === "dang" ? "associative particle" : "case particle";
          setAnalysis(segment, ["particle"], role, "case-particle-after-nominal", "likely");
        }
        continue;
      }
      if (QUESTION_PARTICLES.has(key)) {
        setAnalysis(segment, ["particle"], "question or alternative particle", "question-particle", "likely");
        if (index === clause.length - 1) {
          segment.sentenceBoundaryAfter = true;
          segment.sentenceBoundaryRule = "question-particle";
        }
        continue;
      }
      if (FINAL_PARTICLES.has(key) && index === clause.length - 1) {
        setAnalysis(segment, ["particle"], "sentence-final particle", "final-particle", "likely");
        segment.sentenceBoundaryAfter = true;
        segment.sentenceBoundaryRule = prevIsVerb ? "finite-verb-final-particle" : "nominal-final-particle";
        continue;
      }
      if (IMPERATIVE_PARTICLES.has(key)) {
        setAnalysis(segment, ["particle"], prevIsVerb ? "imperative particle" : "indefinite particle", "imperative-particle-context", "likely");
        continue;
      }
      if (FOCUS_PARTICLES.has(key)) {
        setAnalysis(segment, ["particle"], prevIsVerb ? "concessive converb" : "focus particle: also; even", "focus-particle-context", "likely");
        continue;
      }
      if (key === "ni") {
        setAnalysis(segment, ["particle"], "topic particle", "topic-ni", "high");
        continue;
      }
      if (key === "shes" && (segment.inVerb || segment.verbInfo)) {
        setAnalysis(segment, ["verb"], SPECIAL_VERBS.shes, "verb-lexicon-shes", "high");
        continue;
      }
      if (QUOTATIVES.has(key)) {
        setAnalysis(segment, ["particle"], "quotative particle: saying; thus", "quotative-particle", "likely");
        continue;
      }
      if ((key === "med" || key === "min") && (segment.inVerb || segment.verbInfo)) {
        setAnalysis(segment, ["verb"], SPECIAL_VERBS[key], "negative-existential-or-copula", "high");
        continue;
      }
      if (NEGATION.has(key)) {
        const following = clause[index + 1];
        const tense = key === "ma" ? "past or imperative predicate" : "present or future predicate";
        setAnalysis(segment, ["negation"], `negation before ${tense}`, "ma-mi-tense-selection", "likely");
        if (following && (following.inVerb || following.verbInfo)) {
          following.grammarAnalysis = {
            posCandidates: ["verb"],
            selectedPos: "verb",
            grammaticalFunction: key === "ma" ? "negated past/imperative verb" : "negated present/future verb",
            rule: "negation-verb-context",
            confidence: "likely"
          };
        }
        continue;
      }
      if (PLURAL_MARKERS.has(key)) {
        setAnalysis(segment, ["particle"], "plural marker", "plural-marker-list", "likely");
        continue;
      }
      if (EMPHASIS_MARKERS.has(key)) {
        setAnalysis(segment, ["particle"], "emphasising determiner", "emphasis-determiner-list", "likely");
        continue;
      }
      if (QUANTIFIERS.has(key)) {
        setAnalysis(segment, ["pronoun", "noun"], "quantifier: all; other; each; some; many", "quantifier-list", "tentative");
        continue;
      }
      if (LIMITING_DETERMINERS.has(key)) {
        setAnalysis(segment, ["particle"], "limiting determiner: merely; just; about", "limiting-determiner-list", "likely");
        continue;
      }
      if (PRONOUNS2.has(key)) {
        setAnalysis(segment, ["pronoun"], "personal, reflexive, interrogative or indefinite pronoun", "pronoun-lexical-list", "likely");
        continue;
      }
      if (NOMINALIZERS.has(key) && (key === "pa" || key === "ba" || segment.morphology?.kind === "nominalizer" || prevIsVerb)) {
        setAnalysis(segment, ["nominalizer"], "nominalizer or verbal-noun suffix", "nominalizer-list", "likely");
        continue;
      }
      const relatorGloss = RELATOR_NOUNS[key];
      if (relatorGloss && (index > 0 && GENITIVE.has(norm(clause[index - 1]?.wylie)) || index + 1 < clause.length && SPATIAL_CASE.has(norm(clause[index + 1]?.wylie)))) {
        setAnalysis(segment, ["noun"], `relator noun: ${relatorGloss}`, "relator-noun-genitive-or-spatial-case", "likely");
        continue;
      }
      const specialVerb = SPECIAL_VERBS[key];
      if (specialVerb && (segment.inVerb || segment.verbInfo || prevIsVerb || ["yin", "yod", "'dug", "med", "min", "lags", "mchis", "gda'", "red"].includes(key))) {
        setAnalysis(segment, ["verb"], specialVerb, "special-verb-lexicon", "likely");
        continue;
      }
      if (ADVERBS2.has(key)) {
        setAnalysis(segment, ["adverb"], "adverbial expression", "adverb-lexical-list", "likely");
        continue;
      }
    }
  }
}

// src/lib/verbinator.ts
function buildVerbinatorStemIndex(records) {
  const index = /* @__PURE__ */ new Map();
  const registerStem = (stemRaw, tense, lemma, info, isInflectedStem) => {
    const stemLower = stemRaw.trim().replace(/\uFEFF/g, "").replace(/\s+/g, " ").replace(/[/_]+$/g, "").trim().toLowerCase();
    if (!stemLower || stemLower === "-") return;
    const existing = index.get(stemLower);
    if (!existing) {
      index.set(stemLower, {
        lemma,
        tenses: tense ? [tense] : [],
        ...info.transitivity ? { transitivity: info.transitivity } : {},
        ...info.volition ? { volition: info.volition } : {},
        syntaxFrames: [...info.syntaxFrames],
        ...isInflectedStem ? { isInflectedStem: true } : {}
      });
      return;
    }
    if (tense && !existing.tenses.includes(tense)) existing.tenses.push(tense);
    if (!existing.transitivity && info.transitivity) existing.transitivity = info.transitivity;
    if (!existing.volition && info.volition) existing.volition = info.volition;
    for (const frame of info.syntaxFrames) {
      if (!existing.syntaxFrames.includes(frame)) existing.syntaxFrames.push(frame);
    }
    if (!isInflectedStem) {
      existing.isInflectedStem = false;
      existing.lemma = lemma;
    }
  };
  for (const { wylie, info: infos } of records) {
    const lemmaLower = wylie.trim().replace(/\uFEFF/g, "").replace(/\s+/g, " ").replace(/[/_]+$/g, "").trim().toLowerCase();
    for (const info of infos) {
      if (info.crossRefLemma) {
        registerStem(
          wylie,
          info.crossRefTense ?? "",
          info.crossRefLemma,
          info,
          true
        );
        continue;
      }
      let lemmaHasStem = false;
      const tenseLists = [
        ["present", info.present],
        ["past", info.past],
        ["future", info.future],
        ["imperative", info.imperative]
      ];
      for (const [tense, stems] of tenseLists) {
        for (const stem of stems) {
          const isSelf = stem.trim().replace(/\uFEFF/g, "").replace(/\s+/g, " ").replace(/[/_]+$/g, "").trim().toLowerCase() === lemmaLower;
          if (isSelf) lemmaHasStem = true;
          registerStem(stem, tense, wylie, info, !isSelf);
        }
      }
      if (!lemmaHasStem) registerStem(wylie, "", wylie, info, false);
    }
  }
  return index;
}
function extractBracedTerms(line) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const re = /\{([^}]+)\}/g;
  let match;
  while ((match = re.exec(line)) !== null) {
    const term = match[1].replace(/\s+/g, " ").trim();
    if (!term || term === "-" || term.length > 48) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(term);
  }
  return out;
}
function unescapeVerbinatorText(raw) {
  return raw.replace(/\\n/g, "\n").trim();
}
function parseVerbinatorEntry(raw) {
  const text = unescapeVerbinatorText(raw);
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const info = {
    present: [],
    past: [],
    future: [],
    imperative: [],
    syntaxFrames: []
  };
  let hasTrans = false;
  let hasIntrans = false;
  let hasVol = false;
  let hasInvol = false;
  const syntaxSeen = /* @__PURE__ */ new Set();
  for (const line of lines) {
    if (/^Present:/i.test(line)) {
      info.present.push(...extractBracedTerms(line.replace(/^Present:\s*/i, "")));
    } else if (/^Past:/i.test(line)) {
      info.past.push(...extractBracedTerms(line.replace(/^Past:\s*/i, "")));
    } else if (/^Future:/i.test(line)) {
      info.future.push(...extractBracedTerms(line.replace(/^Future:\s*/i, "")));
    } else if (/^Imperative:/i.test(line)) {
      info.imperative.push(...extractBracedTerms(line.replace(/^Imperative:\s*/i, "")));
    } else if (/^Meaning:/i.test(line)) {
      const m = line.replace(/^Meaning:\s*/i, "").trim();
      if (m) info.meaning = info.meaning ? `${info.meaning} ${m}` : m;
    } else if (/^Auxil+ary:/i.test(line)) {
      info.isAuxiliary = true;
    } else if (/^Syntax:/i.test(line)) {
      const re = /\[([^\]]+)\]/g;
      let m;
      while ((m = re.exec(line)) !== null) {
        const frame = m[1].trim();
        if (frame && !syntaxSeen.has(frame.toLowerCase())) {
          syntaxSeen.add(frame.toLowerCase());
          info.syntaxFrames.push(frame);
        }
      }
    }
    if (/\bTransitive:/i.test(line)) hasTrans = true;
    if (/\bIntransitive:/i.test(line)) hasIntrans = true;
    if (/\bVoluntary:/i.test(line)) hasVol = true;
    if (/\bInvoluntary:/i.test(line)) hasInvol = true;
    const xrefMatch = line.match(
      /gives?\s+as\s+(?:the\s+|a\s+)?(present|past|future|imperative)\s+(?:of|to)\s+\{([^}]+)\}/i
    );
    if (xrefMatch && !info.crossRefLemma) {
      info.crossRefTense = xrefMatch[1].toLowerCase();
      info.crossRefLemma = xrefMatch[2].replace(/\s+/g, " ").trim();
    }
  }
  info.present = Array.from(new Set(info.present));
  info.past = Array.from(new Set(info.past));
  info.future = Array.from(new Set(info.future));
  info.imperative = Array.from(new Set(info.imperative));
  if (hasTrans && hasIntrans) info.transitivity = "both";
  else if (hasTrans) info.transitivity = "transitive";
  else if (hasIntrans) info.transitivity = "intransitive";
  if (hasVol && hasInvol) info.volition = "both";
  else if (hasVol) info.volition = "voluntary";
  else if (hasInvol) info.volition = "involuntary";
  return info;
}
function formatVerbinatorPreview(raw) {
  const info = parseVerbinatorEntry(raw);
  if (info.meaning) {
    return info.meaning;
  }
  if (info.crossRefLemma && info.crossRefTense) {
    return `${info.crossRefTense} stem of ${info.crossRefLemma}`;
  }
  const firstLine = unescapeVerbinatorText(raw).split("\n").find(Boolean) ?? "";
  return firstLine.replace(/\{([^}]+)\}/g, "$1").trim();
}

// src/lib/lookup.ts
var TIBETAN_REGEX = /[\u0F00-\u0FFF]/;
function containsTibetan(input) {
  return TIBETAN_REGEX.test(input);
}
function cleanWylieKey(raw) {
  return raw.trim().replace(/\uFEFF/g, "").replace(/\s+/g, " ").replace(/[/_]+$/g, "").trim();
}
function normalizeForLookup(raw) {
  return cleanWylieKey(raw).replace(/^\/+\s*/, "").replace(/^\*|\*$/g, "").replace(/[;,.:]+$/g, "").trim();
}
function toWylieFromInput(input, converter) {
  const trimmed = input.trim();
  if (!trimmed) return "";
  if (containsTibetan(trimmed)) {
    try {
      return cleanWylieKey(converter.to_ewts(trimmed).replace(/[/_]+/g, " ").replace(/\s+/g, " "));
    } catch {
      return trimmed;
    }
  }
  return cleanWylieKey(trimmed);
}
function getLetterBucket(wylieLower) {
  if (!wylieLower) return "other";
  const ch = wylieLower[0];
  if (ch === "'" || ch === "\u2019" || ch === "`") return "'";
  if (ch >= "a" && ch <= "z") return ch;
  return "other";
}
var TIBETAN_LETTER_TO_WYLIE_BUCKETS = {
  "\u0F40": ["k"],
  "\u0F41": ["k"],
  "\u0F42": ["g"],
  "\u0F44": ["n"],
  "\u0F45": ["c"],
  "\u0F46": ["c"],
  "\u0F47": ["j"],
  "\u0F49": ["n"],
  "\u0F4F": ["t"],
  "\u0F50": ["t"],
  "\u0F51": ["d"],
  "\u0F53": ["n"],
  "\u0F54": ["p"],
  "\u0F55": ["p"],
  "\u0F56": ["b"],
  "\u0F58": ["m"],
  "\u0F59": ["t"],
  "\u0F5A": ["t"],
  "\u0F5B": ["d"],
  "\u0F5D": ["w", "v"],
  "\u0F5E": ["z"],
  "\u0F5F": ["z"],
  "\u0F60": ["'"],
  "\u0F61": ["y"],
  "\u0F62": ["r"],
  "\u0F63": ["l"],
  "\u0F64": ["s"],
  "\u0F66": ["s"],
  "\u0F67": ["h"],
  "\u0F68": ["a", "e", "i", "o", "u"]
};
function isTibetanAlphabetLetter(letter) {
  return Object.prototype.hasOwnProperty.call(TIBETAN_LETTER_TO_WYLIE_BUCKETS, letter);
}
function extractCrossRefTerms(definitions) {
  const found = /* @__PURE__ */ new Set();
  const crossRefRegex = /\{([^}]+)\}/g;
  for (const def of definitions) {
    let match;
    while ((match = crossRefRegex.exec(def)) !== null) {
      const cleaned = normalizeForLookup(match[1]);
      if (cleaned && cleaned.length <= 80 && !cleaned.includes("http")) {
        found.add(cleaned);
      }
    }
    crossRefRegex.lastIndex = 0;
  }
  return Array.from(found);
}
function parseActiveDicts(raw) {
  const result = /* @__PURE__ */ new Set();
  for (const part of raw.toLowerCase().split(",")) {
    const trimmed = part.trim();
    if (trimmed === "ry" || trimmed === "iw" || trimmed === "84000" || trimmed === "tcm" || trimmed === "verb" || trimmed === "dm") {
      result.add(trimmed);
    }
  }
  if (result.size === 0) {
    result.add("ry");
    result.add("iw");
    result.add("84000");
    result.add("tcm");
    result.add("verb");
    result.add("dm");
  }
  return result;
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var DATA_DIR = path.resolve(__dirname, "data");
var RY_FILE = path.join(DATA_DIR, "02-RangjungYeshe");
var IW_FILE = path.join(DATA_DIR, "08-IvesWaldo");
var E84_DICT_FILE = path.join(DATA_DIR, "43-84000Dict");
var E84_DEFS_FILE = path.join(DATA_DIR, "44-84000Definitions");
var E84_SYN_FILE = path.join(DATA_DIR, "45-84000Synonyms");
var E84_SKT_FILE = path.join(DATA_DIR, "46-84000Skt");
var TCM_FILE = path.join(DATA_DIR, "25-tshig-mdzod-chen-mo-Tib");
var VERB_FILE = path.join(DATA_DIR, "26-Verbinator");
var CUSTOM_DM_FILE = path.join(DATA_DIR, "custom-dharmamitra.json");
var ADMIN_AUTH_FILE = path.join(DATA_DIR, "admin-auth.json");
var GITHUB_RAW_BASE = "https://raw.githubusercontent.com/christiansteinert/tibetan-dictionary/master/_input/dictionaries/public";
var RY_SOURCE_URL = `${GITHUB_RAW_BASE}/02-RangjungYeshe`;
var IW_SOURCE_URL = `${GITHUB_RAW_BASE}/08-IvesWaldo`;
var E84_DICT_SOURCE_URL = `${GITHUB_RAW_BASE}/43-84000Dict`;
var E84_DEFS_SOURCE_URL = `${GITHUB_RAW_BASE}/44-84000Definitions`;
var E84_SYN_SOURCE_URL = `${GITHUB_RAW_BASE}/45-84000Synonyms`;
var E84_SKT_SOURCE_URL = `${GITHUB_RAW_BASE}/46-84000Skt`;
var TCM_SOURCE_URL = `${GITHUB_RAW_BASE}/25-tshig-mdzod-chen-mo-Tib`;
var VERB_SOURCE_URL = `${GITHUB_RAW_BASE}/26-Verbinator`;
var ewts = new EwtsConverter();
var unicodeCache = /* @__PURE__ */ new Map();
var DHARMAMITRA_TRANSLATE_URL = "https://dharmamitra.org/api-search/cat-translate/v1/translate";
var EXPLAIN_STYLE_INSTRUCTION = "Provide a clear English translation followed by a brief explanation of key terms and grammar.";
var CJK_SCRIPT_REGEX = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
var explainCache = /* @__PURE__ */ new Map();
function sanitizeExplainOutput(raw) {
  let text = raw.replace(/\r/g, "");
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/gi, (_m, label) => label);
  return text.split("\n").map((line) => line.replace(/[ \t]{2,}/g, " ").trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
var EXPLAIN_HEADING_LINE_REGEX = /^\s*(?:#{1,6}\s*|\*{1,2}\s*)?(?:terminology(?:\s+and\s+grammar)?|explanation(?:\s+of\s+(?:key\s+)?terms(?:\s+and\s+grammar)?)?|(?:key\s+)?terms(?:\s+and\s+grammar)?|grammar(?:\s+(?:notes?|explanation|breakdown))?|breakdown|notes?)\s*[:.]?\s*\*{0,2}\s*$/i;
function splitExplainSections(cleaned) {
  let translation = cleaned;
  let explanation = "";
  const hrMatch = cleaned.split(/\n\s*(?:\*{3,}|-{3,}|_{3,})\s*\n/);
  if (hrMatch.length >= 2) {
    translation = hrMatch[0].trim();
    explanation = hrMatch.slice(1).join("\n\n").trim();
  } else {
    const headingMatch = cleaned.match(
      /\n\s*(?:#{1,6}\s*)?\*{0,2}(?:Terminology|Explanation|Key Terms|Terms and Grammar|Breakdown|Grammar|Notes?)\b/i
    );
    if (headingMatch && headingMatch.index !== void 0 && headingMatch.index > 0) {
      translation = cleaned.slice(0, headingMatch.index).trim();
      explanation = cleaned.slice(headingMatch.index).trim();
    }
  }
  if (explanation) {
    explanation = explanation.split("\n").filter((line) => !EXPLAIN_HEADING_LINE_REGEX.test(line)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  translation = translation.replace(/^(?:#{1,6}\s*)?\*{0,2}\s*translation\s*\*{0,2}\s*:\s*\*{0,2}\s*/i, "").replace(/^(?:#{1,6}\s*)?\*{0,2}\s*translation\s*\*{0,2}\s*\n+\s*/i, "").trim();
  return { translation, explanation };
}
var FEATURED_WYLIE_TERMS = [
  "rig pa",
  "stong pa nyid",
  "rdzogs pa chen po",
  "byang chub sems",
  "snying rje",
  "ye shes",
  "'od gsal",
  "sku gsum",
  "bden pa gnyis",
  "rten cing 'brel bar 'byung ba",
  "tshad med bzhi",
  "chos dbyings"
];
function toTibetan(wylie) {
  const key = wylie.trim();
  if (!key) return "";
  const cached = unicodeCache.get(key);
  if (cached !== void 0) return cached;
  let result = "";
  try {
    result = ewts.to_unicode(key).replace(/་$/g, "").trim();
  } catch {
    result = "";
  }
  if (unicodeCache.size < 8e4) {
    unicodeCache.set(key, result);
  }
  return result;
}
function cleanDefinition(raw) {
  return raw.replace(/\\n/g, "\n").replace(/\r/g, "").replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function strip84000CategoryTag(raw) {
  return raw.replace(/^<(person|place|term|text)>\s*/i, "").replace(/\s*\(Original glossary entry:\s*https?:\/\/[^)]+\)\s*/gi, " ").trim();
}
function convertTcmToTibetan(raw) {
  return raw.replace(/\{([^}]*)\}/g, (_m, inner) => {
    const normalized = inner.replace(/,/g, " / ").replace(/\s+/g, " ").trim();
    try {
      return " " + ewts.to_unicode(normalized).trim() + " ";
    } catch {
      return " " + normalized + " ";
    }
  }).replace(/་\s*།/g, "\u0F0D").replace(/།\s*་/g, "\u0F0D ").replace(/([གཤ])\s*།/g, "$1 ").replace(/།\s*།/g, "\u0F0D").replace(/།(?=[\u0F00-\u0FFF])/g, "\u0F0D ").replace(/\s+([.,;:])/g, "$1").replace(/(\d\))\s+/g, "$1 ").replace(/\s{2,}/g, " ").trim();
}
function truncatePreview(text, maxLen = 135, isTcm = false) {
  const flat = isTcm ? convertTcmToTibetan(text).replace(/\s+/g, " ").trim() : strip84000CategoryTag(text).replace(/\{([^}]+)\}/g, "$1").replace(/\s+/g, " ").trim();
  if (flat.length <= maxLen) return flat;
  const sliced = flat.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  const lastTsek = isTcm ? sliced.lastIndexOf("\u0F0B") : -1;
  const cut = Math.max(lastSpace, lastTsek);
  return (cut > maxLen * 0.55 ? sliced.slice(0, cut) : sliced).trimEnd() + "\u2026";
}
function matchesDictFilter(rec, dict) {
  if (dict === "dm") return false;
  if (dict === "ry") return rec.inRy;
  if (dict === "iw") return rec.inIw;
  if (dict === "84000") return rec.in84000;
  if (dict === "tcm") return rec.inTcm;
  if (dict === "verb") return rec.inVerb;
  if (dict === "shared") return rec.inAll;
  return true;
}
var customDmEntries = /* @__PURE__ */ new Map();
function loadCustomDmEntries() {
  customDmEntries.clear();
  try {
    if (!fs.existsSync(CUSTOM_DM_FILE)) return;
    const raw = fs.readFileSync(CUSTOM_DM_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (!item || typeof item.wylie !== "string" || typeof item.definition !== "string") continue;
      const wylie = cleanWylieKey(item.wylie);
      const definition = item.definition.trim();
      if (!wylie || !definition) continue;
      const wylieLower = wylie.toLowerCase();
      customDmEntries.set(wylieLower, {
        wylie,
        wylieLower,
        tibetan: typeof item.tibetan === "string" && item.tibetan ? item.tibetan : toTibetan(wylie),
        letter: getLetterBucket(wylieLower),
        syllableCount: wylie.split(/\s+/).filter(Boolean).length || 1,
        definition,
        preview: truncatePreview(definition, 135),
        createdAt: typeof item.createdAt === "string" ? item.createdAt : (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  } catch (err) {
    console.warn("Could not load custom Dharmamitra entries:", err);
  }
}
function saveCustomDmEntries() {
  fs.mkdirSync(path.dirname(CUSTOM_DM_FILE), { recursive: true });
  const tmpFile = `${CUSTOM_DM_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(Array.from(customDmEntries.values()), null, 2), "utf8");
  fs.renameSync(tmpFile, CUSTOM_DM_FILE);
}
function findCustomDmEntry(rawWylie) {
  const cleaned = cleanWylieKey(rawWylie);
  if (!cleaned) return null;
  const direct = customDmEntries.get(cleaned.toLowerCase());
  if (direct) return direct;
  const normalized = normalizeForLookup(cleaned);
  if (normalized && normalized !== cleaned) {
    return customDmEntries.get(normalized.toLowerCase()) ?? null;
  }
  return null;
}
function customDmToSearchHit(entry, matchType) {
  return {
    wylie: entry.wylie,
    tibetan: entry.tibetan,
    inRy: false,
    inIw: false,
    in84000: false,
    inTcm: false,
    inDm: true,
    inAll: false,
    ryCount: 0,
    iwCount: 0,
    e84Count: 0,
    tcmCount: 0,
    dmCount: 1,
    preview: entry.preview,
    previewSource: "dm",
    matchType
  };
}
function sourcePresenceCount(rec) {
  return Number(rec.inRy) + Number(rec.inIw) + Number(rec.in84000) + Number(rec.inTcm) + Number(rec.inVerb);
}
function get84000PrimaryEntries(rec) {
  return rec.e84Defs.length > 0 ? rec.e84Defs : rec.e84Dict;
}
function getAnyPreview(rec, preferred = "all") {
  if (preferred === "ry" && rec.inRy) {
    return { text: rec.ry[0] ?? "", source: "ry" };
  }
  if (preferred === "iw" && rec.inIw) {
    return { text: rec.iw[0] ?? "", source: "iw" };
  }
  if (preferred === "84000" && rec.in84000) {
    const src = rec.e84Dict[0] ?? rec.e84Defs[0] ?? rec.e84Skt[0] ?? rec.e84Syn[0] ?? "";
    return { text: src, source: "84000" };
  }
  if (preferred === "tcm" && rec.inTcm) {
    return { text: rec.tcm[0] ?? "", source: "tcm" };
  }
  if (preferred === "verb" && rec.inVerb) {
    return { text: formatVerbinatorPreview(rec.verb[0] ?? ""), source: "verb" };
  }
  if (rec.inRy) return { text: rec.ry[0] ?? "", source: "ry" };
  if (rec.inIw) return { text: rec.iw[0] ?? "", source: "iw" };
  if (rec.in84000) {
    const src = rec.e84Dict[0] ?? rec.e84Defs[0] ?? rec.e84Skt[0] ?? rec.e84Syn[0] ?? "";
    return { text: src, source: "84000" };
  }
  if (rec.inTcm) return { text: rec.tcm[0] ?? "", source: "tcm" };
  return { text: formatVerbinatorPreview(rec.verb[0] ?? ""), source: "verb" };
}
async function ensureDictionaryFile(filePath, url, label) {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 5e4) {
    return;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  console.log(`Downloading ${label} dictionary data...`);
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to fetch ${label} (${resp.status})`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  fs.writeFileSync(filePath, buf);
}
var store = {
  ready: false,
  ryRawCount: 0,
  iwRawCount: 0,
  e84DictRawCount: 0,
  e84DefsRawCount: 0,
  e84SynRawCount: 0,
  e84SktRawCount: 0,
  tcmRawCount: 0,
  verbRawCount: 0,
  ryHeadwordCount: 0,
  iwHeadwordCount: 0,
  e84HeadwordCount: 0,
  tcmHeadwordCount: 0,
  verbHeadwordCount: 0,
  sharedHeadwordCount: 0,
  totalHeadwords: 0,
  byKey: /* @__PURE__ */ new Map(),
  byLower: /* @__PURE__ */ new Map(),
  verbInfoByKey: /* @__PURE__ */ new Map(),
  verbStemIndex: /* @__PURE__ */ new Map(),
  allRecords: [],
  sortedLowerKeys: [],
  sortedKeyToRecord: [],
  sharedKeys: [],
  letterBuckets: /* @__PURE__ */ new Map(),
  letterCounts: {}
};
function ingestFile(filePath, dict) {
  const content = fs.readFileSync(filePath, "utf8");
  const lines = content.split("\n");
  let rawCount = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line[0] === "#") continue;
    const pipeIdx = line.indexOf("|");
    if (pipeIdx <= 0) continue;
    const wylie = cleanWylieKey(line.slice(0, pipeIdx));
    const def = cleanDefinition(line.slice(pipeIdx + 1));
    if (!wylie || !def) continue;
    rawCount++;
    let rec = store.byKey.get(wylie);
    if (!rec) {
      const wylieLower = wylie.toLowerCase();
      rec = {
        wylie,
        wylieLower,
        ry: [],
        iw: [],
        e84Dict: [],
        e84Defs: [],
        e84Syn: [],
        e84Skt: [],
        tcm: [],
        verb: [],
        ryLower: "",
        iwLower: "",
        e84Lower: "",
        verbLower: "",
        inRy: false,
        inIw: false,
        in84000: false,
        inTcm: false,
        inVerb: false,
        inAll: false,
        syllableCount: wylie.split(" ").length
      };
      store.byKey.set(wylie, rec);
      let lowerList = store.byLower.get(wylieLower);
      if (!lowerList) {
        lowerList = [];
        store.byLower.set(wylieLower, lowerList);
      }
      lowerList.push(wylie);
    }
    const bucket = rec[dict];
    if (!bucket.includes(def)) {
      bucket.push(def);
    }
    if (dict === "ry") rec.inRy = true;
    else if (dict === "iw") rec.inIw = true;
    else if (dict === "tcm") rec.inTcm = true;
    else if (dict === "verb") rec.inVerb = true;
    else rec.in84000 = true;
  }
  return rawCount;
}
async function loadLexicon() {
  const t0 = Date.now();
  await Promise.all([
    ensureDictionaryFile(RY_FILE, RY_SOURCE_URL, "Rangjung Yeshe"),
    ensureDictionaryFile(IW_FILE, IW_SOURCE_URL, "Ives Waldo"),
    ensureDictionaryFile(E84_DICT_FILE, E84_DICT_SOURCE_URL, "84000 Glossary"),
    ensureDictionaryFile(E84_DEFS_FILE, E84_DEFS_SOURCE_URL, "84000 Definitions"),
    ensureDictionaryFile(E84_SYN_FILE, E84_SYN_SOURCE_URL, "84000 Synonyms"),
    ensureDictionaryFile(E84_SKT_FILE, E84_SKT_SOURCE_URL, "84000 Sanskrit"),
    ensureDictionaryFile(TCM_FILE, TCM_SOURCE_URL, "Tshig Mdzod Chen Mo"),
    ensureDictionaryFile(VERB_FILE, VERB_SOURCE_URL, "Verbinator")
  ]);
  store.ryRawCount = ingestFile(RY_FILE, "ry");
  store.iwRawCount = ingestFile(IW_FILE, "iw");
  store.e84DictRawCount = ingestFile(E84_DICT_FILE, "e84Dict");
  store.e84DefsRawCount = ingestFile(E84_DEFS_FILE, "e84Defs");
  store.e84SynRawCount = ingestFile(E84_SYN_FILE, "e84Syn");
  store.e84SktRawCount = ingestFile(E84_SKT_FILE, "e84Skt");
  store.tcmRawCount = ingestFile(TCM_FILE, "tcm");
  store.verbRawCount = ingestFile(VERB_FILE, "verb");
  const records = Array.from(store.byKey.values());
  let ryHeadwords = 0;
  let iwHeadwords = 0;
  let e84Headwords = 0;
  let tcmHeadwords = 0;
  let verbHeadwords = 0;
  let sharedHeadwords = 0;
  for (const rec of records) {
    rec.inAll = rec.inRy && rec.inIw && rec.in84000 && rec.inTcm;
    if (rec.inRy) {
      ryHeadwords++;
      rec.ryLower = rec.ry.join("\n").toLowerCase();
    }
    if (rec.inIw) {
      iwHeadwords++;
      rec.iwLower = rec.iw.join("\n").toLowerCase();
    }
    if (rec.in84000) {
      e84Headwords++;
      rec.e84Lower = [...rec.e84Dict, ...rec.e84Defs, ...rec.e84Skt].join("\n").toLowerCase();
    }
    if (rec.inTcm) {
      tcmHeadwords++;
    }
    if (rec.inVerb) {
      verbHeadwords++;
      const parsedList = rec.verb.map(parseVerbinatorEntry);
      store.verbInfoByKey.set(rec.wylie, parsedList);
      rec.verbLower = parsedList.map((v) => v.meaning ?? "").filter(Boolean).join("\n").toLowerCase();
    }
    if (rec.inAll) {
      sharedHeadwords++;
      store.sharedKeys.push(rec.wylie);
    }
    const letter = getLetterBucket(rec.wylieLower);
    let bucket = store.letterBuckets.get(letter);
    if (!bucket) {
      bucket = [];
      store.letterBuckets.set(letter, bucket);
    }
    bucket.push(rec);
  }
  records.sort((a, b) => {
    if (a.wylieLower < b.wylieLower) return -1;
    if (a.wylieLower > b.wylieLower) return 1;
    return a.wylie < b.wylie ? -1 : a.wylie > b.wylie ? 1 : 0;
  });
  store.allRecords = records;
  store.verbStemIndex = buildVerbinatorStemIndex(
    records.filter((rec) => rec.inVerb).map((rec) => ({ wylie: rec.wylie, info: store.verbInfoByKey.get(rec.wylie) ?? [] }))
  );
  store.sortedLowerKeys = records.map((r) => r.wylieLower);
  store.sortedKeyToRecord = records;
  store.ryHeadwordCount = ryHeadwords;
  store.iwHeadwordCount = iwHeadwords;
  store.e84HeadwordCount = e84Headwords;
  store.tcmHeadwordCount = tcmHeadwords;
  store.verbHeadwordCount = verbHeadwords;
  store.sharedHeadwordCount = sharedHeadwords;
  store.totalHeadwords = records.length;
  for (const [letter, bucket] of store.letterBuckets.entries()) {
    bucket.sort((a, b) => a.wylieLower.localeCompare(b.wylieLower));
    store.letterCounts[letter] = bucket.length;
  }
  store.ready = true;
  console.log(
    `Lexicon ready in ${Date.now() - t0}ms \u2014 ${store.totalHeadwords.toLocaleString()} unique headwords (RY ${store.ryRawCount.toLocaleString()}, IW ${store.iwRawCount.toLocaleString()}, 84000 ${store.e84HeadwordCount.toLocaleString()}, TCM ${store.tcmHeadwordCount.toLocaleString()}, Verbinator ${store.verbHeadwordCount.toLocaleString()} headwords; ${store.sharedHeadwordCount.toLocaleString()} shared across core 4).`
  );
}
function findRecordByWylie(rawWylie) {
  const cleaned = cleanWylieKey(rawWylie);
  if (!cleaned) return null;
  const exact = store.byKey.get(cleaned);
  if (exact) return exact;
  const lowerMatches = store.byLower.get(cleaned.toLowerCase());
  if (lowerMatches && lowerMatches.length > 0) {
    const sorted = lowerMatches.map((k) => store.byKey.get(k)).filter(Boolean).sort((a, b) => sourcePresenceCount(b) - sourcePresenceCount(a));
    return sorted[0] ?? null;
  }
  const normalized = normalizeForLookup(cleaned);
  if (normalized !== cleaned) {
    return findRecordByWylie(normalized);
  }
  return null;
}
function lowerBound(arr, target) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = lo + hi >>> 1;
    if (arr[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function toSearchHit(rec, dict, matchType) {
  const pref = dict === "ry" || dict === "iw" || dict === "84000" || dict === "tcm" || dict === "verb" ? dict : "all";
  const { text, source } = getAnyPreview(rec, pref);
  return {
    wylie: rec.wylie,
    tibetan: toTibetan(rec.wylie),
    inRy: rec.inRy,
    inIw: rec.inIw,
    in84000: rec.in84000,
    inTcm: rec.inTcm,
    inVerb: rec.inVerb,
    inAll: rec.inAll,
    ryCount: rec.ry.length,
    iwCount: rec.iw.length,
    e84Count: get84000PrimaryEntries(rec).length,
    tcmCount: rec.tcm.length,
    verbCount: rec.verb.length,
    preview: truncatePreview(text, 135, source === "tcm"),
    previewSource: source,
    matchType
  };
}
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function searchWylie(queryLower, dict, limit, offset) {
  const exactHits = [];
  const prefixHits = [];
  const seen = /* @__PURE__ */ new Set();
  const exactKeys = store.byLower.get(queryLower);
  if (exactKeys) {
    for (const k of exactKeys) {
      const rec = store.byKey.get(k);
      if (rec && matchesDictFilter(rec, dict) && !seen.has(rec.wylie)) {
        seen.add(rec.wylie);
        exactHits.push(rec);
      }
    }
  }
  const startIdx = lowerBound(store.sortedLowerKeys, queryLower);
  const MAX_PREFIX_COLLECT = 600;
  for (let i = startIdx; i < store.sortedLowerKeys.length && prefixHits.length < MAX_PREFIX_COLLECT; i++) {
    const keyLower = store.sortedLowerKeys[i];
    if (!keyLower.startsWith(queryLower)) break;
    const rec = store.sortedKeyToRecord[i];
    if (!matchesDictFilter(rec, dict) || seen.has(rec.wylie)) continue;
    seen.add(rec.wylie);
    prefixHits.push(rec);
  }
  prefixHits.sort((a, b) => {
    if (a.syllableCount !== b.syllableCount) return a.syllableCount - b.syllableCount;
    const diff = sourcePresenceCount(b) - sourcePresenceCount(a);
    if (diff !== 0) return diff;
    return a.wylieLower.length - b.wylieLower.length;
  });
  const subHits = [];
  if (exactHits.length + prefixHits.length < 30 && queryLower.length >= 2) {
    const MAX_SUB = 150;
    for (let i = 0; i < store.allRecords.length && subHits.length < MAX_SUB; i++) {
      const rec = store.allRecords[i];
      if (!matchesDictFilter(rec, dict) || seen.has(rec.wylie)) continue;
      if (rec.wylieLower.includes(queryLower)) {
        seen.add(rec.wylie);
        subHits.push(rec);
      }
    }
    subHits.sort((a, b) => {
      const diff = sourcePresenceCount(b) - sourcePresenceCount(a);
      if (diff !== 0) return diff;
      if (a.syllableCount !== b.syllableCount) return a.syllableCount - b.syllableCount;
      return a.wylieLower.length - b.wylieLower.length;
    });
  }
  const combined = [];
  for (const r of exactHits) combined.push(toSearchHit(r, dict, "exact"));
  if (dict === "all" || dict === "dm") {
    const dmExact = customDmEntries.get(queryLower);
    if (dmExact && !seen.has(dmExact.wylie)) {
      seen.add(dmExact.wylie);
      combined.push(customDmToSearchHit(dmExact, "exact"));
    }
  }
  for (const r of prefixHits) combined.push(toSearchHit(r, dict, "prefix"));
  if (dict === "all" || dict === "dm") {
    const dmPrefix = [];
    for (const dm of customDmEntries.values()) {
      if (seen.has(dm.wylie)) continue;
      if (dm.wylieLower.startsWith(queryLower)) {
        seen.add(dm.wylie);
        dmPrefix.push(dm);
      }
    }
    dmPrefix.sort((a, b) => a.wylieLower.localeCompare(b.wylieLower));
    for (const dm of dmPrefix) combined.push(customDmToSearchHit(dm, "prefix"));
  }
  for (const r of subHits) combined.push(toSearchHit(r, dict, "substring"));
  if ((dict === "all" || dict === "dm") && queryLower.length >= 2) {
    for (const dm of customDmEntries.values()) {
      if (seen.has(dm.wylie)) continue;
      if (dm.wylieLower.includes(queryLower)) {
        seen.add(dm.wylie);
        combined.push(customDmToSearchHit(dm, "substring"));
      }
    }
  }
  return {
    total: combined.length,
    results: combined.slice(offset, offset + limit)
  };
}
function searchEnglish(queryLower, dict, limit, offset) {
  if (dict === "tcm") {
    return { total: 0, results: [] };
  }
  const scored = [];
  const wordRegex = new RegExp(`\\b${escapeRegExp(queryLower)}\\b`, "i");
  for (let i = 0; i < store.allRecords.length; i++) {
    const rec = store.allRecords[i];
    if (!matchesDictFilter(rec, dict)) continue;
    const ryText = dict === "iw" || dict === "84000" || dict === "verb" ? "" : rec.ryLower;
    const iwText = dict === "ry" || dict === "84000" || dict === "verb" ? "" : rec.iwLower;
    const e84Text = dict === "ry" || dict === "iw" || dict === "verb" ? "" : rec.e84Lower;
    const verbText = dict === "ry" || dict === "iw" || dict === "84000" ? "" : rec.verbLower;
    const inRy = ryText.includes(queryLower);
    const inIw = iwText.includes(queryLower);
    const inE84 = e84Text.includes(queryLower);
    const inVerb = verbText.includes(queryLower);
    if (!inRy && !inIw && !inE84 && !inVerb) continue;
    let score = 0;
    const matchedSources = Number(inRy) + Number(inIw) + Number(inE84) + Number(inVerb);
    score += matchedSources * 22;
    score += sourcePresenceCount(rec) * 8;
    const target = inRy ? ryText : inIw ? iwText : inE84 ? e84Text.replace(/^<(person|place|term|text)>\s*/i, "") : verbText;
    const firstSense = target.split(/[;\n,()]/)[0]?.trim() ?? "";
    const firstToken = firstSense.split(/[\s/]+/)[0]?.trim() ?? "";
    if (target === queryLower || firstSense === queryLower) {
      score += 120;
    } else if (target.startsWith(queryLower + ";") || target.startsWith(queryLower + ",") || target.startsWith(queryLower + "/") || target.startsWith(queryLower + " ") || firstToken === queryLower) {
      score += 75;
    } else if (wordRegex.test(target)) {
      score += 35;
    }
    const shortestDef = Math.min(
      inRy ? rec.ry[0]?.length ?? 999 : 999,
      inIw ? rec.iw[0]?.length ?? 999 : 999,
      inE84 ? rec.e84Dict[0]?.length ?? rec.e84Defs[0]?.length ?? 999 : 999,
      inVerb ? verbText.length : 999
    );
    score += Math.max(0, 30 - Math.floor(shortestDef / 15));
    score -= Math.min(20, rec.syllableCount * 2);
    scored.push({ rec, score });
    if (scored.length >= 3e3) break;
  }
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.rec.wylieLower.length - b.rec.wylieLower.length;
  });
  const sliced = scored.slice(offset, offset + limit).map(({ rec }) => toSearchHit(rec, dict, "definition"));
  if (dict === "all" || dict === "dm") {
    const dmMatches = [];
    for (const dm of customDmEntries.values()) {
      if (dm.definition.toLowerCase().includes(queryLower) || dm.wylieLower.includes(queryLower)) {
        dmMatches.push(customDmToSearchHit(dm, "definition"));
      }
    }
    if (dmMatches.length > 0 && dict === "dm") {
      return {
        total: dmMatches.length,
        results: dmMatches.slice(offset, offset + limit)
      };
    }
    if (dmMatches.length > 0) {
      const merged = [
        ...sliced,
        ...dmMatches.filter((h) => !sliced.some((s) => s.wylie === h.wylie))
      ];
      return {
        total: scored.length + dmMatches.length,
        results: merged.slice(0, limit)
      };
    }
  }
  return {
    total: scored.length,
    results: sliced
  };
}
function getRelatedCompounds(wylie, limit = 18) {
  const prefix = wylie.toLowerCase() + " ";
  const startIdx = lowerBound(store.sortedLowerKeys, prefix);
  const candidates = [];
  for (let i = startIdx; i < store.sortedLowerKeys.length && candidates.length < 200; i++) {
    const keyLower = store.sortedLowerKeys[i];
    if (!keyLower.startsWith(prefix)) break;
    candidates.push(store.sortedKeyToRecord[i]);
  }
  candidates.sort((a, b) => {
    if (a.syllableCount !== b.syllableCount) return a.syllableCount - b.syllableCount;
    const diff = sourcePresenceCount(b) - sourcePresenceCount(a);
    if (diff !== 0) return diff;
    return a.wylieLower.length - b.wylieLower.length;
  });
  return candidates.slice(0, limit).map((r) => toSearchHit(r, "all", "prefix"));
}
function getComponentTerms(wylie) {
  const syllables = wylie.split(" ").filter(Boolean);
  if (syllables.length <= 1) return [];
  const seen = /* @__PURE__ */ new Set([wylie.toLowerCase()]);
  const components = [];
  for (let len = Math.min(syllables.length - 1, 3); len >= 1; len--) {
    for (let start = 0; start + len <= syllables.length; start++) {
      const phrase = syllables.slice(start, start + len).join(" ");
      if (seen.has(phrase.toLowerCase())) continue;
      const rec = findRecordByWylie(phrase);
      if (rec) {
        seen.add(phrase.toLowerCase());
        const { text, source } = getAnyPreview(rec, "all");
        components.push({
          wylie: rec.wylie,
          tibetan: toTibetan(rec.wylie),
          inRy: rec.inRy,
          inIw: rec.inIw,
          in84000: rec.in84000,
          inTcm: rec.inTcm,
          inVerb: rec.inVerb,
          preview: truncatePreview(text, 85, source === "tcm")
        });
      }
      if (components.length >= 12) return components;
    }
  }
  return components;
}
function recordInSources(rec, sources) {
  return sources.has("ry") && rec.inRy || sources.has("iw") && rec.inIw || sources.has("84000") && rec.in84000 || sources.has("tcm") && rec.inTcm || sources.has("verb") && rec.inVerb;
}
function analyzePhrase(inputText, sources = /* @__PURE__ */ new Set(["ry", "iw", "84000", "tcm", "verb", "dm"]), segmenter = "dp") {
  const isTibetanInput = containsTibetan(inputText);
  const fullWylie = isTibetanInput ? ewts.to_ewts(inputText).replace(/\u0F0B/g, " ").replace(/_+/g, " ").replace(/\s+/g, " ").trim() : inputText.trim().replace(/_+/g, " ").replace(/\s+/g, " ");
  const get84000Meta = (rec) => {
    const allRaw = [...rec.e84Defs, ...rec.e84Dict];
    let firstCat;
    let hasTermCat = false;
    for (const raw of allRaw) {
      const cat = parse84000Entry(raw).category;
      if (!cat) continue;
      if (!firstCat) firstCat = cat;
      if (cat === "term") {
        hasTermCat = true;
        break;
      }
    }
    const category = hasTermCat ? "term" : firstCat;
    const firstSktRaw = rec.e84Skt[0] ?? "";
    const sanskrit = firstSktRaw ? strip84000CategoryTag(firstSktRaw).trim() : "";
    return {
      category,
      sanskrit: sanskrit || void 0,
      hasAny: Boolean(category || sanskrit)
    };
  };
  const toMatchedSegment = (matchedRec, surfaceText, opts) => {
    const showRy = sources.has("ry") && matchedRec.inRy;
    const showIw = sources.has("iw") && matchedRec.inIw;
    const show84 = sources.has("84000") && matchedRec.in84000;
    const showTcm = sources.has("tcm") && matchedRec.inTcm;
    const showVerb = sources.has("verb") && matchedRec.inVerb;
    const e84Primary = matchedRec.e84Dict[0] ?? matchedRec.e84Defs[0] ?? matchedRec.e84Skt[0] ?? "";
    const e84Meta = show84 ? get84000Meta(matchedRec) : { hasAny: false };
    const morph = opts?.morphology ?? (matchedRec.syllableCount === 1 ? getStandaloneMorphology(matchedRec.wylie) : void 0);
    const stemVerbInfo = matchedRec.syllableCount === 1 ? store.verbStemIndex.get(matchedRec.wylieLower) : void 0;
    return {
      text: surfaceText,
      wylie: matchedRec.wylie,
      tibetan: toTibetan(matchedRec.wylie),
      isPunctuation: false,
      found: true,
      inRy: showRy,
      inIw: showIw,
      in84000: show84,
      inTcm: showTcm,
      inVerb: showVerb,
      inDm: false,
      inAll: matchedRec.inAll,
      ryPreview: showRy && matchedRec.ry[0] ? truncatePreview(matchedRec.ry[0], 95) : "",
      iwPreview: showIw && matchedRec.iw[0] ? truncatePreview(matchedRec.iw[0], 95) : "",
      e84Preview: show84 && e84Primary ? truncatePreview(e84Primary, 95) : "",
      tcmPreview: showTcm && matchedRec.tcm[0] ? truncatePreview(matchedRec.tcm[0], 95, true) : "",
      verbPreview: showVerb && matchedRec.verb[0] ? truncatePreview(formatVerbinatorPreview(matchedRec.verb[0]), 95) : "",
      dmPreview: "",
      ...opts?.fusedSuffix ? { surfaceText, fusedSuffix: opts.fusedSuffix } : {},
      ...matchedRec.syllableCount >= 2 ? { isCompound: true } : {},
      ...show84 ? { isDomainTerm: true } : {},
      ...e84Meta.category ? { domainCategory: e84Meta.category } : {},
      ...e84Meta.sanskrit ? { sanskrit: e84Meta.sanskrit } : {},
      ...morph ? { morphology: morph } : {},
      ...stemVerbInfo ? { verbInfo: stemVerbInfo } : {}
    };
  };
  const toDmMatchedSegment = (dm, surfaceText, opts) => ({
    text: surfaceText,
    wylie: dm.wylie,
    tibetan: dm.tibetan,
    isPunctuation: false,
    found: true,
    inRy: false,
    inIw: false,
    in84000: false,
    inTcm: false,
    inDm: true,
    inAll: false,
    ryPreview: "",
    iwPreview: "",
    e84Preview: "",
    tcmPreview: "",
    dmPreview: truncatePreview(dm.definition, 95),
    ...opts?.fusedSuffix ? { surfaceText, fusedSuffix: opts.fusedSuffix } : {},
    ...dm.syllableCount >= 2 ? { isCompound: true } : {},
    ...opts?.morphology ? { morphology: opts.morphology } : {}
  });
  const lookupForDp = (candidate) => {
    const rec = findRecordByWylie(candidate);
    if (rec && recordInSources(rec, sources)) {
      const e84Meta = sources.has("84000") && rec.in84000 ? get84000Meta(rec) : { hasAny: false };
      return {
        payload: { kind: "record", rec },
        matchedWylie: rec.wylie,
        sourceCount: sourcePresenceCount(rec),
        in84000: sources.has("84000") && rec.in84000,
        hasSanskritOrCategory: e84Meta.hasAny,
        ...e84Meta.category ? { domainCategory: e84Meta.category } : {},
        isVerb: sources.has("verb") && rec.inVerb
      };
    }
    if (sources.has("dm")) {
      const dm = findCustomDmEntry(candidate);
      if (dm) {
        return {
          payload: { kind: "dm", dm },
          matchedWylie: dm.wylie,
          sourceCount: 1,
          in84000: false,
          hasSanskritOrCategory: false,
          isVerb: false
        };
      }
    }
    return null;
  };
  let exactMatch = null;
  const fullNoShad = fullWylie.replace(/^[\s/]+|[\s/]+$/g, "").replace(/\s+/g, " ").trim();
  const fullStripped = fullWylie.replace(/[/;,.:!?()[\]]+/g, " ").replace(/\s+/g, " ").trim();
  const exactCandidates = Array.from(new Set([fullNoShad, fullStripped].filter(Boolean)));
  for (const candidate of exactCandidates) {
    const hit = lookupForDp(candidate);
    if (hit) {
      exactMatch = hit.payload.kind === "record" ? toMatchedSegment(hit.payload.rec, candidate) : toDmMatchedSegment(hit.payload.dm, candidate);
      break;
    }
    for (const fused of getFusedCandidates(candidate)) {
      const stemHit = lookupForDp(fused.stem);
      if (stemHit) {
        exactMatch = stemHit.payload.kind === "record" ? toMatchedSegment(stemHit.payload.rec, candidate, {
          fusedSuffix: fused.suffix,
          morphology: fused.morphology
        }) : toDmMatchedSegment(stemHit.payload.dm, candidate, {
          fusedSuffix: fused.suffix,
          morphology: fused.morphology
        });
        break;
      }
    }
    if (exactMatch) break;
  }
  const clauseParts = fullWylie.split(/(\/\/|\/|[;,.:!?()[\]]+)/);
  const segments = [];
  const alternativeHeadwords = [];
  const seenAlternativeHeadwords = /* @__PURE__ */ new Set();
  for (const part of clauseParts) {
    if (!part || !part.trim()) continue;
    const trimmedPart = part.trim();
    if (/^(\/\/|\/|[;,.:!?()[\]]+)$/.test(trimmedPart)) {
      segments.push({
        text: trimmedPart,
        wylie: trimmedPart,
        tibetan: trimmedPart === "//" ? "\u0F0E" : trimmedPart === "/" ? "\u0F0D" : trimmedPart,
        isPunctuation: true,
        found: false,
        inRy: false,
        inIw: false,
        in84000: false,
        inTcm: false,
        inDm: false,
        inAll: false,
        ryPreview: "",
        iwPreview: "",
        e84Preview: "",
        tcmPreview: "",
        dmPreview: ""
      });
      continue;
    }
    const syllables = trimmedPart.split(/\s+/).filter(Boolean);
    const choices = segmenter === "actib" ? segmentClauseActib(syllables, lookupForDp, ANALYZE_MAX_LOOKAHEAD) : segmentClauseDP(syllables, lookupForDp, ANALYZE_MAX_LOOKAHEAD);
    const choicesByStart = new Map(choices.map((choice) => [choice.start, choice]));
    for (let start = 0; start < syllables.length; start++) {
      for (let len = 2; len <= Math.min(ANALYZE_MAX_LOOKAHEAD, syllables.length - start); len++) {
        const end = start + len;
        if (choicesByStart.get(start)?.end === end) continue;
        const phrase = syllables.slice(start, start + len).join(" ");
        const phraseKey = phrase.toLowerCase();
        if (seenAlternativeHeadwords.has(phraseKey)) continue;
        const phraseHit = lookupForDp(phrase);
        if (!phraseHit) continue;
        seenAlternativeHeadwords.add(phraseKey);
        alternativeHeadwords.push(
          phraseHit.payload.kind === "record" ? toMatchedSegment(phraseHit.payload.rec, phrase) : toDmMatchedSegment(phraseHit.payload.dm, phrase)
        );
      }
    }
    for (const choice of choices) {
      if (choice.match) {
        const opts = choice.match.fusedSuffix ? { fusedSuffix: choice.match.fusedSuffix, morphology: choice.match.morphology } : void 0;
        segments.push(
          choice.match.payload.kind === "record" ? toMatchedSegment(choice.match.payload.rec, choice.surfaceText, opts) : toDmMatchedSegment(choice.match.payload.dm, choice.surfaceText, opts)
        );
      } else {
        segments.push({
          text: choice.surfaceText,
          wylie: choice.surfaceText,
          tibetan: toTibetan(choice.surfaceText),
          isPunctuation: false,
          found: false,
          inRy: false,
          inIw: false,
          in84000: false,
          inTcm: false,
          inDm: false,
          inAll: false,
          ryPreview: "",
          iwPreview: "",
          e84Preview: "",
          tcmPreview: "",
          dmPreview: "",
          ...choice.fallbackMorphology ? { morphology: choice.fallbackMorphology } : {}
        });
      }
    }
  }
  if (segmenter === "actib") {
    applyActibGrammarRules(segments);
  } else {
    applyTibetanGrammarRules(segments);
  }
  annotateClauseSyntax(segments);
  return {
    original: inputText,
    normalizedWylie: fullWylie,
    fullTibetan: isTibetanInput ? inputText : toTibetan(fullWylie),
    isTibetanInput,
    exactMatch,
    segments,
    alternativeHeadwords,
    segmenter
  };
}
function parse84000Entry(raw) {
  let text = raw.trim();
  let category = null;
  const catMatch = text.match(/^<(person|place|term|text)>\s*/i);
  if (catMatch) {
    category = catMatch[1].toLowerCase();
    text = text.slice(catMatch[0].length);
  }
  let sourceUrl = null;
  const urlMatch = text.match(/\(Original glossary entry:\s*(https?:\/\/[^)\s]+)\)/i);
  if (urlMatch) {
    sourceUrl = urlMatch[1];
    text = text.replace(urlMatch[0], "").replace(/\s+\n/g, "\n").trim();
  }
  return { category, text, sourceUrl };
}
var SESSION_TTL_MS = 12 * 60 * 60 * 1e3;
var SESSION_SIGNING_KEY = process.env.SESSION_SECRET?.trim() ? Buffer.from(process.env.SESSION_SECRET.trim(), "utf8") : crypto.randomBytes(32);
var adminAuthRecord = null;
var revokedTokenIds = /* @__PURE__ */ new Map();
var loginAttempts = /* @__PURE__ */ new Map();
function getEnvAdminPasscode() {
  return process.env.ADMIN_PASSCODE?.trim() || "";
}
function loadAdminAuthRecord() {
  adminAuthRecord = null;
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return;
    const raw = fs.readFileSync(ADMIN_AUTH_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed.algorithm === "scrypt" && typeof parsed.salt === "string" && typeof parsed.hash === "string" && parsed.salt.length > 0 && parsed.hash.length > 0) {
      adminAuthRecord = {
        algorithm: "scrypt",
        salt: parsed.salt,
        hash: parsed.hash,
        createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : (/* @__PURE__ */ new Date()).toISOString()
      };
    }
  } catch (err) {
    console.error("Could not load admin auth record:", err);
  }
}
function getAuthState() {
  if (getEnvAdminPasscode()) {
    return { configured: true, needsSetup: false, source: "env" };
  }
  if (adminAuthRecord) {
    return { configured: true, needsSetup: false, source: "claimed" };
  }
  return { configured: false, needsSetup: true, source: "none" };
}
function hashPasscodeScrypt(passcode) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString("hex");
    crypto.scrypt(passcode, salt, 64, (err, derived) => {
      if (err) {
        reject(err);
        return;
      }
      resolve({
        algorithm: "scrypt",
        salt,
        hash: derived.toString("hex"),
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    });
  });
}
function verifyPasscodeScrypt(passcode, record) {
  return new Promise((resolve) => {
    crypto.scrypt(passcode, record.salt, 64, (err, derived) => {
      if (err) {
        resolve(false);
        return;
      }
      const expected = Buffer.from(record.hash, "hex");
      if (expected.length !== derived.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(expected, derived));
    });
  });
}
function verifyEnvPasscode(supplied, configured) {
  const a = crypto.createHash("sha256").update(supplied, "utf8").digest();
  const b = crypto.createHash("sha256").update(configured, "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}
function pruneRevokedTokens() {
  const now = Date.now();
  for (const [jti, exp] of revokedTokenIds.entries()) {
    if (exp <= now) revokedTokenIds.delete(jti);
  }
}
function issueAdminToken(source) {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payloadObj = {
    role: "admin",
    src: source,
    exp: expiresAt,
    jti: crypto.randomUUID()
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SIGNING_KEY).update(payloadB64).digest("base64url");
  return { token: `${payloadB64}.${sig}`, expiresAt };
}
var ADMIN_COOKIE_NAME = "tsig_admin_session";
function parseCookieValue(cookieHeader, name) {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key !== name) continue;
    const rawVal = part.slice(eqIdx + 1).trim();
    try {
      return decodeURIComponent(rawVal);
    } catch {
      return null;
    }
  }
  return null;
}
function buildAdminCookieHeader(token, maxAgeSeconds) {
  return `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`;
}
function isSameOriginOrCustomHeader(req) {
  if (req.headers["x-requested-with"]) return true;
  const origin = req.headers.origin;
  if (typeof origin !== "string" || !origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = String(req.headers["x-forwarded-host"] ?? "").split(",")[0].trim().toLowerCase();
    const host = String(req.headers.host ?? "").trim().toLowerCase();
    return Boolean(originHost && (originHost === forwardedHost || originHost === host));
  } catch {
    return false;
  }
}
function verifyAdminTokenValue(token) {
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;
  const expectedSig = crypto.createHmac("sha256", SESSION_SIGNING_KEY).update(payloadB64).digest();
  const actualSig = Buffer.from(sigB64, "base64url");
  if (expectedSig.length !== actualSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (parsed.role !== "admin") return null;
    if (typeof parsed.exp !== "number" || parsed.exp <= Date.now()) return null;
    if (typeof parsed.jti !== "string" || !parsed.jti) return null;
    pruneRevokedTokens();
    if (revokedTokenIds.has(parsed.jti)) return null;
    const src = parsed.src === "env" ? "env" : "claimed";
    return { jti: parsed.jti, exp: parsed.exp, src };
  } catch {
    return null;
  }
}
function verifyAdminRequest(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    const verified = verifyAdminTokenValue(token);
    if (verified) return { ...verified, via: "bearer" };
  }
  const cookieToken = parseCookieValue(req.headers.cookie, ADMIN_COOKIE_NAME);
  if (cookieToken) {
    const verified = verifyAdminTokenValue(cookieToken);
    if (verified) return { ...verified, via: "cookie" };
  }
  return null;
}
function checkLoginRateLimit(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) return true;
  return entry.count < 10;
}
function recordLoginFailure(ip) {
  const now = Date.now();
  const windowMs = 15 * 60 * 1e3;
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
  }
}
function clearLoginFailures(ip) {
  loginAttempts.delete(ip);
}
function requireAdmin(req, res, next) {
  const verified = verifyAdminRequest(req);
  if (!verified) {
    res.setHeader("Cache-Control", "no-store");
    res.status(401).json({ error: "Admin sign-in required." });
    return;
  }
  if (verified.via === "cookie" && !isSameOriginOrCustomHeader(req)) {
    res.setHeader("Cache-Control", "no-store");
    res.status(403).json({ error: "Cross-site request blocked." });
    return;
  }
  next();
}
async function startServer() {
  const app = express();
  app.use(express.json());
  loadCustomDmEntries();
  loadAdminAuthRecord();
  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });
  app.get("/ready", (_req, res) => {
    if (!store.ready) {
      res.status(503).json({ status: "loading", message: "Dictionary data is not ready yet." });
      return;
    }
    res.status(200).json({ status: "ready" });
  });
  app.get("/api/auth/status", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const state = getAuthState();
    const verified = verifyAdminRequest(req);
    res.json({
      configured: state.configured,
      needsSetup: state.needsSetup,
      authenticated: Boolean(verified),
      source: state.source
    });
  });
  app.post("/api/auth/setup", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (getEnvAdminPasscode()) {
      res.status(409).json({ error: "Admin access is already configured via server secret." });
      return;
    }
    if (adminAuthRecord) {
      res.status(409).json({ error: "Admin password has already been claimed." });
      return;
    }
    const rawPasscode = typeof req.body?.passcode === "string" ? req.body.passcode.trim() : "";
    if (rawPasscode.length < 8) {
      res.status(400).json({ error: "Choose a password with at least 8 characters." });
      return;
    }
    if (rawPasscode.length > 128) {
      res.status(400).json({ error: "Password exceeds 128 characters." });
      return;
    }
    try {
      const record = await hashPasscodeScrypt(rawPasscode);
      fs.mkdirSync(path.dirname(ADMIN_AUTH_FILE), { recursive: true });
      fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(record, null, 2), {
        flag: "wx",
        mode: 384
      });
      adminAuthRecord = record;
      const { token, expiresAt } = issueAdminToken("claimed");
      res.setHeader("Set-Cookie", buildAdminCookieHeader(token, Math.floor(SESSION_TTL_MS / 1e3)));
      res.status(201).json({ expiresAt, source: "claimed" });
    } catch (err) {
      const code = err?.code;
      if (code === "EEXIST") {
        loadAdminAuthRecord();
        res.status(409).json({ error: "Admin password has already been claimed." });
        return;
      }
      console.error("Failed to persist admin auth record:", err);
      res.status(500).json({ error: "Could not save admin password." });
    }
  });
  app.post("/api/auth/login", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    if (!checkLoginRateLimit(ip)) {
      res.status(429).json({ error: "Too many failed attempts. Try again later." });
      return;
    }
    const state = getAuthState();
    if (!state.configured) {
      res.status(409).json({ error: "No admin password is set yet. Complete setup first." });
      return;
    }
    const rawPasscode = typeof req.body?.passcode === "string" ? req.body.passcode.trim() : "";
    if (!rawPasscode) {
      res.status(400).json({ error: "Enter the admin password." });
      return;
    }
    const envPasscode = getEnvAdminPasscode();
    let ok = false;
    let source = "claimed";
    if (envPasscode) {
      ok = verifyEnvPasscode(rawPasscode, envPasscode);
      source = "env";
    } else if (adminAuthRecord) {
      ok = await verifyPasscodeScrypt(rawPasscode, adminAuthRecord);
      source = "claimed";
    }
    if (!ok) {
      recordLoginFailure(ip);
      res.status(401).json({ error: "Invalid admin password." });
      return;
    }
    clearLoginFailures(ip);
    const { token, expiresAt } = issueAdminToken(source);
    res.setHeader("Set-Cookie", buildAdminCookieHeader(token, Math.floor(SESSION_TTL_MS / 1e3)));
    res.json({ expiresAt, source });
  });
  app.post("/api/auth/logout", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const verified = verifyAdminRequest(req);
    if (verified?.via === "cookie" && !isSameOriginOrCustomHeader(req)) {
      res.status(403).json({ error: "Cross-site request blocked." });
      return;
    }
    if (verified) {
      revokedTokenIds.set(verified.jti, verified.exp);
    }
    res.setHeader("Set-Cookie", buildAdminCookieHeader("", 0));
    res.json({ ok: true });
  });
  app.use("/api", (req, res, next) => {
    if (req.path.startsWith("/auth/")) {
      next();
      return;
    }
    if (!store.ready) {
      res.status(503).json({
        error: "Dictionary data is still loading. Please retry shortly.",
        retryable: true
      });
      return;
    }
    next();
  });
  app.get("/api/meta", (_req, res) => {
    const featured = FEATURED_WYLIE_TERMS.map((t) => {
      const rec = findRecordByWylie(t);
      if (!rec) return null;
      return toSearchHit(rec, "all", "exact");
    }).filter(Boolean);
    res.json({
      totalHeadwords: store.totalHeadwords,
      ryEntries: store.ryRawCount,
      ryHeadwords: store.ryHeadwordCount,
      iwEntries: store.iwRawCount,
      iwHeadwords: store.iwHeadwordCount,
      e84DictEntries: store.e84DictRawCount,
      e84DefEntries: store.e84DefsRawCount,
      e84SktEntries: store.e84SktRawCount,
      e84SynEntries: store.e84SynRawCount,
      e84Headwords: store.e84HeadwordCount,
      tcmEntries: store.tcmRawCount,
      tcmHeadwords: store.tcmHeadwordCount,
      verbEntries: store.verbRawCount,
      verbHeadwords: store.verbHeadwordCount,
      dmHeadwords: customDmEntries.size,
      sharedHeadwords: store.sharedHeadwordCount,
      letterCounts: store.letterCounts,
      featured
    });
  });
  app.get("/api/custom-entries", (_req, res) => {
    const entries = Array.from(customDmEntries.values()).sort(
      (a, b) => a.wylieLower.localeCompare(b.wylieLower)
    );
    res.json({ entries, total: entries.length });
  });
  app.post("/api/custom-entries", requireAdmin, (req, res) => {
    const rawWylie = typeof req.body?.wylie === "string" ? req.body.wylie.trim() : "";
    const rawDef = typeof req.body?.definition === "string" ? req.body.definition.trim() : "";
    if (!rawWylie) {
      res.status(400).json({ error: "Enter a Tibetan or Wylie term to save." });
      return;
    }
    if (rawWylie.length > 240) {
      res.status(400).json({ error: "Term exceeds 240 characters." });
      return;
    }
    if (!rawDef) {
      res.status(400).json({ error: "Enter a Dharmamitra definition before saving." });
      return;
    }
    if (rawDef.length > 4e3) {
      res.status(400).json({ error: "Definition exceeds 4,000 characters." });
      return;
    }
    const wylie = cleanWylieKey(
      containsTibetan(rawWylie) ? toWylieFromInput(rawWylie, ewts) : rawWylie
    ).replace(/[/;,.:!?()[\]]+$/g, "").trim();
    if (!wylie) {
      res.status(400).json({ error: "Could not normalize term to Wylie." });
      return;
    }
    const existingBuiltIn = findRecordByWylie(wylie);
    if (existingBuiltIn) {
      res.status(409).json({
        error: `"${existingBuiltIn.wylie}" already exists in the built-in dictionaries.`,
        existsInBuiltIn: true,
        wylie: existingBuiltIn.wylie
      });
      return;
    }
    const wylieLower = wylie.toLowerCase();
    if (customDmEntries.has(wylieLower)) {
      res.status(409).json({
        error: `"${wylie}" is already saved under Dharmamitra.`,
        alreadySaved: true,
        wylie
      });
      return;
    }
    const created = {
      wylie,
      wylieLower,
      tibetan: toTibetan(wylie),
      letter: getLetterBucket(wylieLower),
      syllableCount: wylie.split(/\s+/).filter(Boolean).length || 1,
      definition: rawDef,
      preview: truncatePreview(rawDef, 135),
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    customDmEntries.set(wylieLower, created);
    try {
      saveCustomDmEntries();
    } catch (err) {
      customDmEntries.delete(wylieLower);
      console.error("Failed to persist custom Dharmamitra entry:", err);
      res.status(500).json({ error: "Could not save entry to disk." });
      return;
    }
    res.status(201).json({
      entry: created,
      dmHeadwords: customDmEntries.size
    });
  });
  app.delete("/api/custom-entries", requireAdmin, (req, res) => {
    const rawWylie = String(req.query.wylie ?? "").trim();
    if (!rawWylie) {
      res.status(400).json({ error: "Missing wylie query parameter." });
      return;
    }
    const queryWylie = containsTibetan(rawWylie) ? toWylieFromInput(rawWylie, ewts) : cleanWylieKey(rawWylie);
    const existing = findCustomDmEntry(queryWylie);
    if (!existing) {
      res.status(404).json({ error: "Dharmamitra entry not found." });
      return;
    }
    customDmEntries.delete(existing.wylieLower);
    try {
      saveCustomDmEntries();
    } catch (err) {
      customDmEntries.set(existing.wylieLower, existing);
      console.error("Failed to delete custom Dharmamitra entry:", err);
      res.status(500).json({ error: "Could not update saved entries." });
      return;
    }
    res.json({ deleted: existing.wylie, dmHeadwords: customDmEntries.size });
  });
  app.get("/api/search", (req, res) => {
    const rawQ = String(req.query.q ?? "").trim();
    const mode = String(req.query.mode ?? "auto") || "auto";
    const dict = String(req.query.dict ?? "all") || "all";
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    if (!rawQ) {
      res.json({
        query: "",
        normalizedQuery: "",
        detectedMode: "wylie",
        total: 0,
        results: []
      });
      return;
    }
    const isTibetan = containsTibetan(rawQ);
    const normalizedQuery = isTibetan ? toWylieFromInput(rawQ, ewts) : cleanWylieKey(rawQ);
    const queryLower = normalizedQuery.toLowerCase();
    if (mode === "english" && !isTibetan) {
      const data = searchEnglish(queryLower, dict, limit, offset);
      res.json({
        query: rawQ,
        normalizedQuery,
        detectedMode: "english",
        ...data
      });
      return;
    }
    if (mode === "wylie" || isTibetan) {
      const data = searchWylie(queryLower, dict, limit, offset);
      res.json({
        query: rawQ,
        normalizedQuery,
        detectedMode: isTibetan ? "tibetan" : "wylie",
        ...data
      });
      return;
    }
    const wylieData = searchWylie(queryLower, dict, limit, offset);
    if (wylieData.total > 0) {
      const hasExactOrPrefix = wylieData.results.some(
        (r) => r.matchType === "exact" || r.matchType === "prefix"
      );
      if (hasExactOrPrefix) {
        res.json({
          query: rawQ,
          normalizedQuery,
          detectedMode: "wylie",
          ...wylieData
        });
        return;
      }
    }
    const englishData = searchEnglish(queryLower, dict, limit, offset);
    if (englishData.total > 0) {
      res.json({
        query: rawQ,
        normalizedQuery,
        detectedMode: "english",
        ...englishData
      });
      return;
    }
    res.json({
      query: rawQ,
      normalizedQuery,
      detectedMode: "wylie",
      ...wylieData
    });
  });
  app.get("/api/entry", (req, res) => {
    const rawWylie = String(req.query.wylie ?? "").trim();
    if (!rawWylie) {
      res.status(400).json({ error: "Missing wylie query parameter." });
      return;
    }
    const queryWylie = containsTibetan(rawWylie) ? toWylieFromInput(rawWylie, ewts) : rawWylie;
    const rec = findRecordByWylie(queryWylie);
    if (!rec) {
      const dm = findCustomDmEntry(queryWylie);
      if (dm) {
        res.json({
          wylie: dm.wylie,
          tibetan: dm.tibetan,
          inRy: false,
          inIw: false,
          in84000: false,
          inTcm: false,
          inDm: true,
          inAll: false,
          ry: [],
          iw: [],
          tcm: [],
          dm: [dm.definition],
          dmCreatedAt: dm.createdAt,
          e84Entries: [],
          e84Sanskrit: [],
          e84Synonyms: [],
          syllableCount: dm.syllableCount,
          crossRefs: {},
          relatedCompounds: getRelatedCompounds(dm.wylie, 18),
          componentTerms: getComponentTerms(dm.wylie)
        });
        return;
      }
      res.status(404).json({
        error: "Term not found in Rangjung Yeshe, Ives Waldo, 84000, Tshig Mdzod Chen Mo, Verbinator, or Dharmamitra.",
        wylie: queryWylie,
        tibetan: toTibetan(queryWylie)
      });
      return;
    }
    const e84Entries = get84000PrimaryEntries(rec).map(parse84000Entry);
    const e84Sanskrit = rec.e84Skt.map((s) => strip84000CategoryTag(s)).filter(Boolean);
    const e84SynonymsRaw = rec.e84Syn.join("\n");
    const crossRefTerms = extractCrossRefTerms([
      ...rec.ry,
      ...rec.iw,
      ...e84Entries.map((e) => e.text),
      e84SynonymsRaw,
      ...rec.verb
    ]);
    const crossRefs = {};
    for (const term of crossRefTerms) {
      const target = findRecordByWylie(term);
      crossRefs[term] = {
        wylie: target ? target.wylie : term,
        tibetan: toTibetan(target ? target.wylie : term),
        exists: Boolean(target),
        inAll: Boolean(target?.inAll)
      };
    }
    const e84SynonymKeys = extractCrossRefTerms(rec.e84Syn);
    res.json({
      wylie: rec.wylie,
      tibetan: toTibetan(rec.wylie),
      inRy: rec.inRy,
      inIw: rec.inIw,
      in84000: rec.in84000,
      inTcm: rec.inTcm,
      inVerb: rec.inVerb,
      inAll: rec.inAll,
      ry: rec.ry,
      iw: rec.iw,
      tcm: rec.tcm.map(convertTcmToTibetan),
      verb: rec.verb,
      verbInfo: store.verbInfoByKey.get(rec.wylie) ?? [],
      e84Entries,
      e84Sanskrit,
      e84Synonyms: e84SynonymKeys.map((k) => {
        const target = findRecordByWylie(k);
        return {
          wylie: target ? target.wylie : k,
          tibetan: toTibetan(target ? target.wylie : k),
          exists: Boolean(target)
        };
      }),
      syllableCount: rec.syllableCount,
      crossRefs,
      relatedCompounds: getRelatedCompounds(rec.wylie, 18),
      componentTerms: getComponentTerms(rec.wylie)
    });
  });
  app.get("/api/browse", (req, res) => {
    const rawLetter = String(req.query.letter ?? "a").trim();
    const isTibetanLetter = isTibetanAlphabetLetter(rawLetter);
    const letter = isTibetanLetter ? rawLetter : rawLetter.toLowerCase();
    const dict = String(req.query.dict ?? "all") || "all";
    const rawPrefix = String(req.query.prefix ?? "").trim();
    const prefixIsTibetan = containsTibetan(rawPrefix);
    const prefixLower = rawPrefix.toLowerCase();
    const prefixWylieLower = prefixIsTibetan ? toWylieFromInput(rawPrefix, ewts).toLowerCase() : prefixLower;
    const limit = Math.min(120, Math.max(1, Number(req.query.limit) || 48));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const getRecordTibetan = (rec) => {
      if (rec.tibetan === void 0) {
        rec.tibetan = toTibetan(rec.wylie);
      }
      return rec.tibetan;
    };
    const matchesPrefix = (wylieLower, tibetan) => {
      if (!rawPrefix) return true;
      if (prefixIsTibetan) {
        return tibetan.startsWith(rawPrefix) || Boolean(prefixWylieLower) && wylieLower.startsWith(prefixWylieLower);
      }
      return wylieLower.startsWith(prefixLower);
    };
    const bucket = isTibetanLetter ? (TIBETAN_LETTER_TO_WYLIE_BUCKETS[letter] ?? []).flatMap(
      (b) => store.letterBuckets.get(b) ?? []
    ) : store.letterBuckets.get(letter) ?? [];
    const builtInHits = dict === "dm" ? [] : bucket.filter((rec) => {
      if (!matchesDictFilter(rec, dict)) return false;
      if (isTibetanLetter) {
        const tib = getRecordTibetan(rec);
        if (!tib.startsWith(letter)) return false;
        return matchesPrefix(rec.wylieLower, tib);
      }
      if (rawPrefix) {
        const tib = prefixIsTibetan ? getRecordTibetan(rec) : "";
        return matchesPrefix(rec.wylieLower, tib);
      }
      return true;
    }).map((rec) => toSearchHit(rec, dict, "exact"));
    let combined = builtInHits;
    if (isTibetanLetter && combined.length > 1) {
      combined.sort(
        (a, b) => a.tibetan < b.tibetan ? -1 : a.tibetan > b.tibetan ? 1 : a.wylie.toLowerCase().localeCompare(b.wylie.toLowerCase())
      );
    }
    if (dict === "all" || dict === "dm") {
      const dmHits = Array.from(customDmEntries.values()).filter((dm) => {
        if (isTibetanLetter) {
          if (!dm.tibetan.startsWith(letter)) return false;
        } else if (dm.letter !== letter) {
          return false;
        }
        return matchesPrefix(dm.wylieLower, dm.tibetan);
      }).map((dm) => customDmToSearchHit(dm, "exact"));
      if (dmHits.length > 0) {
        combined = [...builtInHits, ...dmHits].sort(
          (a, b) => isTibetanLetter ? a.tibetan < b.tibetan ? -1 : a.tibetan > b.tibetan ? 1 : a.wylie.toLowerCase().localeCompare(b.wylie.toLowerCase()) : a.wylie.toLowerCase().localeCompare(b.wylie.toLowerCase())
        );
      }
    }
    res.json({
      letter,
      dict,
      total: combined.length,
      offset,
      limit,
      results: combined.slice(offset, offset + limit)
    });
  });
  app.get("/api/analyze", (req, res) => {
    const text = String(req.query.text ?? "").trim();
    if (!text) {
      res.json({
        original: "",
        normalizedWylie: "",
        fullTibetan: "",
        isTibetanInput: false,
        exactMatch: null,
        segments: []
      });
      return;
    }
    if (text.length > 2e3) {
      res.status(400).json({ error: "Input text exceeds 2,000 characters." });
      return;
    }
    const sources = parseActiveDicts(String(req.query.dicts ?? ""));
    const requestedSegmenter = req.query.segmenter === "actib" || !req.query.segmenter && process.env.ACTIB_SEGMENTER === "1" ? "actib" : "dp";
    res.json(analyzePhrase(text, sources, requestedSegmenter));
  });
  app.post("/api/explain", async (req, res) => {
    const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    const rawContext = typeof req.body?.context === "string" ? req.body.context.trim() : "";
    if (!rawText) {
      res.status(400).json({ error: "Enter a Tibetan or Wylie passage to explain." });
      return;
    }
    if (rawText.length > 1500) {
      res.status(400).json({ error: "Passage exceeds the 1,500-character limit." });
      return;
    }
    if (CJK_SCRIPT_REGEX.test(rawText) && !containsTibetan(rawText)) {
      res.status(400).json({
        error: "Only Tibetan Unicode or Wylie input is supported for English Explained mode."
      });
      return;
    }
    const isTibetan = containsTibetan(rawText);
    const tibetanText = isTibetan ? rawText : toTibetan(rawText);
    const wylieText = isTibetan ? toWylieFromInput(rawText, ewts) : cleanWylieKey(rawText);
    if (!tibetanText) {
      res.status(400).json({ error: "Could not interpret the passage as Tibetan or Wylie." });
      return;
    }
    const safeContext = rawContext ? rawContext.slice(0, 600) : "";
    const cacheKey = `${tibetanText}||${safeContext}`;
    const cached = explainCache.get(cacheKey);
    if (cached) {
      res.json({ ...cached, cached: true });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25e3);
    try {
      const upstream = await fetch(DHARMAMITRA_TRANSLATE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          input_tibetan: tibetanText,
          input_chinese: "",
          input_pali: "",
          input_sanskrit: "",
          focus: "tibetan",
          target_language: "english",
          context: safeContext,
          style_instruction: EXPLAIN_STYLE_INSTRUCTION
        }),
        signal: controller.signal
      });
      if (upstream.status === 429) {
        res.status(429).json({
          error: "Dharmamitra\u2019s public rate limit was reached (about 10 requests/minute). Please wait a moment and try again."
        });
        return;
      }
      if (!upstream.ok) {
        res.status(502).json({
          error: `Dharmamitra explanation service returned status ${upstream.status}.`
        });
        return;
      }
      const data = await upstream.json();
      const rawTranslation = typeof data?.translation === "string" ? data.translation : "";
      if (!rawTranslation.trim()) {
        res.status(502).json({ error: "Dharmamitra returned an empty explanation." });
        return;
      }
      const cleaned = sanitizeExplainOutput(rawTranslation);
      const { translation, explanation } = splitExplainSections(cleaned);
      const payload = {
        tibetan: tibetanText,
        wylie: wylieText,
        translation,
        explanation,
        rawText: cleaned,
        source: "dharmamitra",
        cached: false
      };
      if (explainCache.size >= 80) {
        const oldestKey = explainCache.keys().next().value;
        if (oldestKey !== void 0) explainCache.delete(oldestKey);
      }
      explainCache.set(cacheKey, payload);
      res.json(payload);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        res.status(504).json({ error: "The explanation request timed out. Please try again." });
        return;
      }
      res.status(502).json({ error: "Could not reach Dharmamitra\u2019s public explanation service." });
    } finally {
      clearTimeout(timer);
    }
  });
  const isProd = process.env.NODE_ENV === "production";
  const distDir = path.resolve(__dirname, "dist");
  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ error: "API route not found." });
        return;
      }
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  const PORT = Number(process.env.PORT) || 3e3;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Tsig Dz\xF6d server listening on 0.0.0.0:${PORT}`);
  });
  void loadLexicon().then(() => {
    console.log("Dictionary initialization completed.");
  }).catch((err) => {
    console.error("Dictionary initialization failed; API remains in not-ready state:", err);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
