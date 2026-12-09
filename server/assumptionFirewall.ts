import {
  SCOPE_CREEP_TRIGGERS,
  VAGUE_PHRASES_DICTIONARY,
  type AmbiguityItem,
  type AssumptionItem,
  type ClientIntentGap,
  type ContradictionItem,
  type DeliverableItem,
  type DuplicateCandidate,
  type FirewallLogEntry,
  type ProjectState,
  type RequirementItem,
  type ScopeRiskItem,
} from '../src/types/briefready.ts';

function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Finds the exact start/end character offsets of a quote inside originalRequest,
 * using exact match first, then case-insensitive, then normalized-whitespace fallback.
 */
export function locateQuoteInSource(
  originalRequest: string,
  quote: string | null | undefined
): { matched: boolean; exactQuote: string | null; startIndex: number | null; endIndex: number | null; sentence: string | null } {
  if (!quote || !quote.trim()) {
    return { matched: false, exactQuote: null, startIndex: null, endIndex: null, sentence: null };
  }
  const q = quote.trim();
  let idx = originalRequest.indexOf(q);
  let matchedLen = q.length;

  if (idx === -1) {
    idx = originalRequest.toLowerCase().indexOf(q.toLowerCase());
  }

  if (idx === -1) {
    // Try matching individual significant tokens (at least 3 words) if minor punctuation differs
    const normOrig = normalizeWhitespace(originalRequest).toLowerCase();
    const normQ = normalizeWhitespace(q).toLowerCase();
    const normIdx = normOrig.indexOf(normQ);
    if (normIdx !== -1) {
      // Approximate position in original text via first 20 chars
      const anchor = normQ.slice(0, Math.min(20, normQ.length));
      const approxIdx = originalRequest.toLowerCase().indexOf(anchor);
      if (approxIdx !== -1) {
        idx = approxIdx;
        matchedLen = Math.min(q.length, originalRequest.length - idx);
      } else {
        return {
          matched: true,
          exactQuote: q,
          startIndex: null,
          endIndex: null,
          sentence: q,
        };
      }
    }
  }

  if (idx === -1) {
    return { matched: false, exactQuote: null, startIndex: null, endIndex: null, sentence: null };
  }

  const exactQuote = originalRequest.slice(idx, idx + matchedLen);
  const sentence = extractContainingSentence(originalRequest, idx, idx + matchedLen);
  return {
    matched: true,
    exactQuote,
    startIndex: idx,
    endIndex: idx + matchedLen,
    sentence,
  };
}

export function extractContainingSentence(text: string, start: number, end: number): string {
  let left = start;
  while (left > 0 && !'.!?\n'.includes(text[left - 1] ?? '')) {
    left--;
  }
  let right = end;
  while (right < text.length && !'.!?\n'.includes(text[right] ?? '')) {
    right++;
  }
  if (right < text.length && '.!?'.includes(text[right] ?? '')) {
    right++;
  }
  return text.slice(left, right).trim();
}

export function splitSentencesWithOffsets(text: string): Array<{ sentence: string; start: number; end: number }> {
  const results: Array<{ sentence: string; start: number; end: number }> = [];
  const regex = /[^.!?\n]+[.!?]?/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const raw = match[0];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const leadingSpaces = raw.indexOf(trimmed);
    const start = match.index + leadingSpaces;
    const end = start + trimmed.length;
    results.push({ sentence: trimmed, start, end });
  }
  return results;
}

/**
 * Deterministic vague-word scanner so common ambiguous terms are always flagged
 * even if an AI pass misses one.
 */
export function scanDeterministicAmbiguities(
  originalRequest: string,
  existingAmbiguities: AmbiguityItem[]
): AmbiguityItem[] {
  const merged = [...existingAmbiguities];
  const existingPhrases = new Set(merged.map((a) => a.phrase.toLowerCase().trim()));
  const lower = originalRequest.toLowerCase();

  let counter = merged.length + 1;
  for (const entry of VAGUE_PHRASES_DICTIONARY) {
    const regex = new RegExp(`\\b${entry.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const match = regex.exec(lower);
    if (!match) continue;

    if (existingPhrases.has(entry.phrase.toLowerCase())) {
      continue;
    }

    const startIndex = match.index;
    const endIndex = startIndex + match[0].length;
    const exactPhrase = originalRequest.slice(startIndex, endIndex);
    const originalSentence = extractContainingSentence(originalRequest, startIndex, endIndex);

    merged.push({
      id: `AMB-${String(counter++).padStart(3, '0')}`,
      phrase: exactPhrase,
      originalSentence,
      startIndex,
      endIndex,
      whyAmbiguous: entry.why,
      possibleInterpretations: entry.interpretations,
      decisionsNeeded: entry.decisions,
      suggestedQuestion: entry.question,
      clarified: false,
    });
    existingPhrases.add(entry.phrase.toLowerCase());
  }

  return merged;
}

/**
 * Deterministic scope-creep risk scanner for open-ended clauses.
 */
export function scanDeterministicScopeCreep(
  originalRequest: string,
  existingRisks: ScopeRiskItem[]
): ScopeRiskItem[] {
  const merged = [...existingRisks];
  const lower = originalRequest.toLowerCase();
  let counter = merged.length + 1;

  for (const trigger of SCOPE_CREEP_TRIGGERS) {
    const idx = lower.indexOf(trigger.phrase);
    if (idx === -1) continue;
    const alreadyExists = merged.some(
      (r) => r.title.toLowerCase() === trigger.title.toLowerCase()
    );
    if (alreadyExists) continue;

    const exact = originalRequest.slice(idx, idx + trigger.phrase.length);
    merged.push({
      id: `RSK-${String(counter++).padStart(3, '0')}`,
      title: trigger.title,
      category: trigger.riskCategory,
      severity: trigger.severity,
      supportingSource: extractContainingSentence(originalRequest, idx, idx + exact.length),
      explanation: trigger.explanation,
      potentialImpact: trigger.impact,
      suggestedResolution: trigger.resolution,
      resolved: false,
    });
  }

  return merged;
}

/**
 * Deterministic contradiction checker for numeric/page/timeline conflicts.
 */
export function scanDeterministicContradictions(
  originalRequest: string,
  existingContradictions: ContradictionItem[]
): ContradictionItem[] {
  const merged = [...existingContradictions];
  const sentences = splitSentencesWithOffsets(originalRequest);

  // Check conflicting explicit page counts across sentences
  const pageCountMatches: Array<{ count: string; sentence: string }> = [];
  const wordToNum: Record<string, string> = {
    one: '1', two: '2', three: '3', four: '4', five: '5',
    six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  };

  for (const s of sentences) {
    const m = s.sentence.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b[\s-]+(?:separate\s+)?pages?\b/i);
    if (m && m[1]) {
      const normalized = wordToNum[m[1].toLowerCase()] ?? m[1];
      pageCountMatches.push({ count: normalized, sentence: s.sentence });
    }
  }

  if (pageCountMatches.length >= 2) {
    const distinct = new Set(pageCountMatches.map((p) => p.count));
    if (distinct.size > 1) {
      const first = pageCountMatches[0]!;
      const second = pageCountMatches.find((p) => p.count !== first.count)!;
      const alreadyReported = merged.some(
        (c) =>
          c.sourceQuoteA === first.sentence ||
          c.sourceQuoteB === second.sentence ||
          c.title.toLowerCase().includes('page')
      );
      if (!alreadyReported) {
        merged.push({
          id: `CTR-${String(merged.length + 1).padStart(3, '0')}`,
          title: 'Conflicting Page Count Requirements',
          statementA: `Specifies ${first.count} pages`,
          sourceQuoteA: first.sentence,
          statementB: `Specifies ${second.count} pages`,
          sourceQuoteB: second.sentence,
          explanation: 'The request contains conflicting statements about the required number of pages. Both statements are preserved pending client confirmation.',
          suggestedQuestion: `Your request mentions both ${first.count} pages and ${second.count} pages. Which exact page count and page list should be included in the approved scope?`,
          resolved: false,
        });
      }
    }
  }

  return merged;
}

/**
 * Deterministic semantic duplicate checker (e.g., mobile devices vs smartphones).
 */
export function scanDeterministicDuplicates(
  requirements: RequirementItem[],
  existingDuplicates: DuplicateCandidate[]
): DuplicateCandidate[] {
  const merged = [...existingDuplicates];
  const synonyms: Array<[RegExp, RegExp, string]> = [
    [/\bmobile devices?\b|\bmobile\b/i, /\bsmartphones?\b|\bphones?\b/i, 'Both requirements specify mobile/smartphone compatibility.'],
    [/\blogin\b|\bsign in\b/i, /\bauthentication\b|\buser accounts?\b/i, 'Both requirements refer to user login and authentication.'],
  ];

  for (let i = 0; i < requirements.length; i++) {
    for (let j = i + 1; j < requirements.length; j++) {
      const a = requirements[i]!;
      const b = requirements[j]!;
      const already = merged.some(
        (d) =>
          (d.requirementIdA === a.id && d.requirementIdB === b.id) ||
          (d.requirementIdA === b.id && d.requirementIdB === a.id)
      );
      if (already) continue;

      const textA = `${a.title} ${a.description} ${a.sourceRef.quote ?? ''}`;
      const textB = `${b.title} ${b.description} ${b.sourceRef.quote ?? ''}`;

      for (const [rx1, rx2, reason] of synonyms) {
        if ((rx1.test(textA) && rx2.test(textB)) || (rx2.test(textA) && rx1.test(textB))) {
          merged.push({
            id: `DUP-${String(merged.length + 1).padStart(3, '0')}`,
            requirementIdA: a.id,
            requirementIdB: b.id,
            titleA: a.title,
            titleB: b.title,
            sourceQuoteA: a.sourceRef.quote,
            sourceQuoteB: b.sourceRef.quote,
            similarityExplanation: reason,
            suggestedMergedTitle: `${a.title} (Merged)`,
            suggestedMergedDescription: `${a.description} Includes: ${b.description}`,
            status: 'pending',
          });
          break;
        }
      }
    }
  }

  return merged;
}

/**
 * Central Server-Side Assumption Firewall.
 * Runs independently of the AI model to guarantee:
 * 1. Confirmed requirements MUST have verifiable source evidence.
 * 2. Unclear requirements MUST retain supporting original wording.
 * 3. Missing items MUST NOT have fabricated quotes.
 * 4. AI suggestions / priorities / draft acceptance criteria are never silently promoted to client-approved.
 * 5. Budget and deadline are never invented if unsupported in the source text.
 * 6. Deliverables are only generated from CONFIRMED requirements.
 */
export function enforceAssumptionFirewall(
  originalRequest: string,
  state: ProjectState,
  approvedClientResponses: string[] = [],
  options: { isAiPass?: boolean } = {}
): ProjectState {
  const { isAiPass = true } = options;
  const logs: FirewallLogEntry[] = [...(state.firewallLogs ?? [])];
  let logSeq = logs.length + 1;

  const addLog = (rule: string, itemRef: string, actionTaken: string) => {
    logs.push({
      id: `FW-${String(logSeq++).padStart(3, '0')}`,
      rule,
      itemRef,
      actionTaken,
    });
  };

  const combinedApprovedSource = [originalRequest, ...approvedClientResponses].join('\n');

  // 1. Validate every requirement against source evidence
  const sanitizedRequirements: RequirementItem[] = state.requirements.map((req) => {
    const next = { ...req, sourceRef: { ...req.sourceRef } };

    // Never allow AI to mark anything Approved/Verified automatically.
    // During human edits (isAiPass === false), allow Approved/Verified/Implemented only for CONFIRMED requirements.
    if (
      (next.lifecycleStatus === 'Approved' || next.lifecycleStatus === 'Verified') &&
      (isAiPass || next.classification !== 'CONFIRMED')
    ) {
      next.lifecycleStatus = next.classification === 'CONFIRMED' ? 'Extracted' : 'Needs clarification';
      addLog('No Auto-Approval', next.id, 'Reset lifecycleStatus from Approved/Verified to Extracted/Needs clarification.');
    }

    if (next.classification === 'MISSING') {
      if (next.sourceRef.quote) {
        next.sourceRef.quote = null;
        next.sourceRef.sentence = null;
        next.sourceRef.startIndex = null;
        next.sourceRef.endIndex = null;
        addLog('No Fabricated Quotes on Missing', next.id, 'Cleared quote from MISSING requirement.');
      }
      next.evidenceStrength = 'None';
      next.lifecycleStatus = 'Needs clarification';
      return next;
    }

    // Check quote traceability against originalRequest or approved client responses
    const matchInOriginal = locateQuoteInSource(originalRequest, next.sourceRef.quote);
    const matchInApproved =
      !matchInOriginal.matched && approvedClientResponses.length > 0
        ? locateQuoteInSource(combinedApprovedSource, next.sourceRef.quote)
        : null;

    if (matchInOriginal.matched && matchInOriginal.exactQuote) {
      next.sourceRef.quote = matchInOriginal.exactQuote;
      next.sourceRef.startIndex = matchInOriginal.startIndex;
      next.sourceRef.endIndex = matchInOriginal.endIndex;
      next.sourceRef.sentence = matchInOriginal.sentence;
      next.sourceRef.sourceType = 'original_request';
      next.sourceRef.sourceLabel = 'Original Client Request';
      next.evidenceStrength = next.classification === 'CONFIRMED' ? 'Strong' : 'Weak';
    } else if (matchInApproved?.matched && matchInApproved.exactQuote) {
      next.sourceRef.quote = matchInApproved.exactQuote;
      next.sourceRef.sourceType = 'client_response';
      next.sourceRef.sourceLabel = 'Client Clarification Response';
      next.evidenceStrength = next.classification === 'CONFIRMED' ? 'Strong' : 'Weak';
    } else {
      // No verifiable source quote! Firewall intervenes!
      if (next.classification === 'CONFIRMED') {
        next.classification = 'MISSING';
        next.isAiSuggestion = true;
        next.sourceRef.quote = null;
        next.sourceRef.sentence = null;
        next.sourceRef.startIndex = null;
        next.sourceRef.endIndex = null;
        next.evidenceStrength = 'None';
        next.lifecycleStatus = 'Proposed';
        addLog(
          'Source Evidence Required for Confirmed',
          next.id,
          `Downgraded "${next.title}" from CONFIRMED to MISSING (AI Suggestion) because no verbatim source quote matched the original request.`
        );
      } else if (next.classification === 'UNCLEAR') {
        next.classification = 'MISSING';
        next.sourceRef.quote = null;
        next.sourceRef.sentence = null;
        next.sourceRef.startIndex = null;
        next.sourceRef.endIndex = null;
        next.evidenceStrength = 'None';
        next.lifecycleStatus = 'Needs clarification';
        addLog(
          'Supporting Phrase Required for Unclear',
          next.id,
          `Reclassified "${next.title}" from UNCLEAR to MISSING because supporting quote could not be verified in the source text.`
        );
      }
    }

    // AI-proposed priority must always be tagged unless explicitly user-confirmed
    if (next.priorityProposedByAi === undefined) {
      next.priorityProposedByAi = true;
    }

    return next;
  });

  // 2. Enforce budget & deadline non-invention in metadata
  const metadata = { ...state.metadata };
  const hasMoneyCue = /(\$|€|£|usd|eur|gbp|budget|cost|price|\d+,\d{3})/i.test(combinedApprovedSource);
  if (!hasMoneyCue && metadata.budget && metadata.budget !== 'To be confirmed') {
    addLog('Never Invent Budget', 'metadata.budget', `Reset unsupported budget "${metadata.budget}" to "To be confirmed".`);
    metadata.budget = 'To be confirmed';
  }
  if (!metadata.budget?.trim()) metadata.budget = 'To be confirmed';

  const hasDateCue =
    /(\b\d{4}\b|\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\b|\b\d{1,2}[\/\-]\d{1,2}|\bwithin\s+\d+\s+(day|week|month)s?\b|\b\d+\s+(day|week|month)s?\b|\bby\s+(monday|tuesday|wednesday|thursday|friday|next\s+week|end\s+of))/i.test(
      combinedApprovedSource
    );
  if (!hasDateCue && metadata.deadline && metadata.deadline !== 'To be confirmed') {
    addLog('Never Invent Deadline', 'metadata.deadline', `Reset unsupported deadline "${metadata.deadline}" to "To be confirmed".`);
    metadata.deadline = 'To be confirmed';
  }
  if (!metadata.deadline?.trim()) metadata.deadline = 'To be confirmed';
  if (!metadata.timeline?.trim()) metadata.timeline = 'To be confirmed';
  if (!metadata.targetAudience?.trim()) metadata.targetAudience = 'To be confirmed';
  if (!metadata.maintenanceAndSupport?.trim()) metadata.maintenanceAndSupport = 'To be confirmed';

  // 3. Deterministic ambiguity, scope creep, contradiction, duplicate safety net
  const ambiguities = scanDeterministicAmbiguities(originalRequest, state.ambiguities).map((amb) => {
    const loc = locateQuoteInSource(originalRequest, amb.phrase);
    return {
      ...amb,
      startIndex: loc.startIndex ?? amb.startIndex,
      endIndex: loc.endIndex ?? amb.endIndex,
      originalSentence: loc.sentence ?? amb.originalSentence,
    };
  });

  const contradictions = scanDeterministicContradictions(originalRequest, state.contradictions);
  const scopeRisks = scanDeterministicScopeCreep(originalRequest, state.scopeRisks);
  const duplicates = scanDeterministicDuplicates(sanitizedRequirements, state.duplicates);

  // 4. Filter deliverables so confirmed deliverables only come from CONFIRMED requirements
  const confirmedReqMap = new Map(
    sanitizedRequirements.filter((r) => r.classification === 'CONFIRMED').map((r) => [r.id, r])
  );
  const validDeliverables: DeliverableItem[] = state.deliverables.filter((d) => {
    if (confirmedReqMap.has(d.requirementId)) return true;
    addLog(
      'Confirmed Deliverables Only',
      d.id,
      `Removed deliverable "${d.name}" because linked requirement ${d.requirementId} is not CONFIRMED.`
    );
    return false;
  });

  // 5. Ensure acceptance criteria are never automatically client-approved
  const sanitizedCriteria = state.acceptanceCriteria.map((ac) => ({
    ...ac,
    isAiDraft: ac.approvedByClient ? ac.isAiDraft : true,
  }));

  // 6. Sanitize assumptions & detect implicit assumptions/intent gaps deterministically
  const rawAssumptions = Array.isArray(state.assumptions) ? state.assumptions : [];
  const sanitizedAssumptions = scanDeterministicAssumptions(
    originalRequest,
    rawAssumptions.map((a) => ({
      ...a,
      status: isAiPass && a.status === 'confirmed' ? 'unverified' : a.status,
    })),
    sanitizedRequirements,
    metadata
  );

  const rawIntentGaps = Array.isArray(state.intentGaps) ? state.intentGaps : [];
  const sanitizedIntentGaps = scanDeterministicIntentGaps(originalRequest, rawIntentGaps);

  return {
    ...state,
    metadata,
    requirements: sanitizedRequirements,
    assumptions: sanitizedAssumptions,
    intentGaps: sanitizedIntentGaps,
    ambiguities,
    contradictions,
    duplicates,
    scopeRisks,
    deliverables: validDeliverables,
    acceptanceCriteria: sanitizedCriteria,
    firewallLogs: logs.slice(-50),
  };
}

export function scanDeterministicAssumptions(
  originalRequest: string,
  existing: AssumptionItem[],
  requirements: RequirementItem[],
  metadata: ProjectState['metadata']
): AssumptionItem[] {
  const result = [...existing];
  const lower = originalRequest.toLowerCase();
  const hasStatement = (kw: string) => result.some((a) => a.statement.toLowerCase().includes(kw.toLowerCase()));
  let seq = result.length + 1;

  // Detect implicit assumptions around vague UX/delivery/content expectations
  if ((lower.includes('website') || lower.includes('site') || lower.includes('store')) && !lower.includes('copy') && !lower.includes('content') && !hasStatement('content')) {
    result.push({
      id: `ASM-${String(seq++).padStart(3, '0')}`,
      category: 'Unverified Assumption',
      statement: 'Client will supply final text copy, product data, and photography unless copywriting is explicitly contracted.',
      originalText: null,
      whyAssumption: 'The request mentions building a site/store without stating who writes copy or provides media assets.',
      potentialImpact: 'Launch delays and surprise copywriting disputes if content ownership is left implicit.',
      suggestedQuestion: 'Will you provide all final text copy and images, or should copywriting/media sourcing be scoped?',
      status: 'unverified',
    });
  }

  if (/\b(login|account|portal|dashboard|admin)\b/i.test(originalRequest) && !/\b(sso|oauth|2fa|mfa|password|email)\b/i.test(originalRequest) && !hasStatement('authentication')) {
    result.push({
      id: `ASM-${String(seq++).padStart(3, '0')}`,
      category: 'Unverified Assumption',
      statement: 'Standard email/password authentication is assumed rather than SSO, OAuth, or MFA.',
      originalText: requirements.find((r) => /login|account|admin|portal|dashboard/i.test(r.title))?.sourceRef.quote ?? null,
      whyAssumption: 'User accounts or login were mentioned without specifying authentication providers or security levels.',
      potentialImpact: 'SSO or enterprise MFA adds substantial engineering and testing effort.',
      suggestedQuestion: 'Should authentication use standard email/password login, or do you require Google/SSO or MFA?',
      status: 'unverified',
    });
  }

  if (metadata.budget === 'To be confirmed' && !hasStatement('budget')) {
    result.push({
      id: `ASM-${String(seq++).padStart(3, '0')}`,
      category: 'Missing Decision',
      statement: 'No confirmed budget range has been stated by the client.',
      originalText: null,
      whyAssumption: 'Scope depth and architectural choices cannot be calibrated without budget confirmation.',
      potentialImpact: 'Risk of proposing solutions outside client financial expectations.',
      suggestedQuestion: 'What target budget range have you allocated for this project?',
      status: 'unverified',
    });
  }

  return result;
}

export function scanDeterministicIntentGaps(
  originalRequest: string,
  existing: ClientIntentGap[]
): ClientIntentGap[] {
  const result = [...existing];
  const lower = originalRequest.toLowerCase();
  let seq = result.length + 1;
  const hasTopic = (t: string) => result.some((g) => g.topic.toLowerCase().includes(t.toLowerCase()));

  const patterns: Array<{
    regex: RegExp;
    topic: string;
    impliedExpectation: string;
    whyGapMatters: string;
    suggestedQuestion: string;
  }> = [
    {
      regex: /\b(store|shop|e-?commerce|sell|checkout|clothing|products?)\b/i,
      topic: 'Storefront Discovery, Checkout & Returns Experience',
      impliedExpectation: 'Clients asking for an online store typically also expect product search/filtering, inventory alerts, order confirmation emails, tax/shipping calculation, and returns handling.',
      whyGapMatters: 'Each unstated e-commerce workflow significantly expands backend and QA scope.',
      suggestedQuestion: 'Which store workflows are required for launch: product filtering, discount codes, tax/shipping calculation, inventory tracking, or automated order emails?',
    },
    {
      regex: /\b(modern|attractive|professional|clean|sleek|redesigned?)\b/i,
      topic: 'Visual Design Direction & Brand Identity',
      impliedExpectation: 'Subjective aesthetic descriptors imply the client has a strong mental picture of layout, typography, imagery, and motion polish.',
      whyGapMatters: 'Without concrete visual references or brand guidelines, the first design iteration risks mismatching client taste.',
      suggestedQuestion: 'Do you have existing brand guidelines/logos, and can you share 2–3 reference sites whose visual style matches your goal?',
    },
    {
      regex: /\b(launch|live|public|customers?|users?)\b/i,
      topic: 'Deployment, Hosting, Domain & Post-Launch Ownership',
      impliedExpectation: 'Clients often expect the developer to handle hosting setup, domain DNS configuration, SSL, analytics, and post-launch fixes as part of "building" the product.',
      whyGapMatters: 'Operational launch tasks require access credentials and clear responsibility boundaries.',
      suggestedQuestion: 'Who will own and pay for hosting, domain DNS, and third-party accounts, and what post-launch support window is expected?',
    },
  ];

  for (const p of patterns) {
    const match = originalRequest.match(p.regex);
    if (match && !hasTopic(p.topic)) {
      result.push({
        id: `GAP-${String(seq++).padStart(3, '0')}`,
        topic: p.topic,
        literalPhrase: match[0],
        impliedExpectation: p.impliedExpectation,
        whyGapMatters: p.whyGapMatters,
        suggestedQuestion: p.suggestedQuestion,
        addressed: false,
      });
    }
  }

  return result;
}

