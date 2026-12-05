import {
  CATEGORY_CHECKLISTS,
  type ApprovalRecord,
  type AuditFinding,
  type AuditReport,
  type BriefSection,
  type ProjectCategory,
  type ProjectState,
  type ReadinessAssessment,
  type ReadinessBlocker,
} from '../src/types/briefready.ts';
import { scanDeterministicAmbiguities } from './assumptionFirewall.ts';

export function createEmptyProjectState(
  originalRequest: string,
  category: ProjectCategory = 'Other',
  title = 'Untitled Project Brief'
): ProjectState {
  const state: ProjectState = {
    metadata: {
      title: title || 'Untitled Project Brief',
      objective: 'To be confirmed',
      description: originalRequest.trim() ? 'Pending AI analysis.' : 'To be confirmed',
      category,
      targetAudience: 'To be confirmed',
      pagesOrScreens: [],
      platformsAndDevices: [],
      userRoles: [],
      integrations: [],
      budget: 'To be confirmed',
      deadline: 'To be confirmed',
      timeline: 'To be confirmed',
      clientResponsibilities: [],
      freelancerResponsibilities: [],
      constraints: [],
      exclusions: [],
      maintenanceAndSupport: 'To be confirmed',
      detectedLanguage: 'English',
      writingStyle: 'Unspecified',
    },
    requirements: [],
    ambiguities: [],
    missingDecisions: [],
    contradictions: [],
    duplicates: [],
    dependencies: [],
    scopeRisks: [],
    questions: [],
    clientResponseProposals: [],
    deliverables: [],
    acceptanceCriteria: [],
    userStories: [],
    briefSections: [],
    scopeChanges: [],
    whatIfScenarios: [],
    devilAdvocate: [],
    expectationComparison: null,
    terminology: [],
    customRules: [],
    firewallLogs: [],
    lastAuditReport: null,
    lastAnalyzedAt: null,
    analysisVersion: 0,
  };

  state.briefSections = buildDefaultBriefSections(state);
  return state;
}

export function buildDefaultBriefSections(state: ProjectState): BriefSection[] {
  const { metadata, requirements, deliverables, acceptanceCriteria, questions, dependencies } = state;
  const confirmedReqs = requirements.filter((r) => r.classification === 'CONFIRMED');
  const functional = confirmedReqs.filter((r) => r.domain === 'Functional');
  const nonFunctional = confirmedReqs.filter((r) => r.domain === 'Non-Functional');
  const design = confirmedReqs.filter((r) => r.domain === 'Design');
  const technical = confirmedReqs.filter((r) => r.domain === 'Technical' || r.domain === 'Integration');
  const unresolvedItems = [
    ...requirements.filter((r) => r.classification !== 'CONFIRMED').map((r) => `- [${r.id}] ${r.title}: ${r.classification}`),
    ...questions.filter((q) => !q.answered).map((q) => `- [${q.id}] (${q.priority}) ${q.question}`),
  ];

  const listOrTbc = (items: string[]) => (items.length > 0 ? items.map((i) => `- ${i}`).join('\n') : 'To be confirmed');

  const sections: Omit<BriefSection, 'order'>[] = [
    {
      id: 'sec-overview',
      key: 'overview',
      title: '1. Project Overview',
      content: metadata.description && metadata.description !== 'Pending AI analysis.' ? metadata.description : 'To be confirmed',
      sourceTag: confirmedReqs.length > 0 ? 'Mixed' : 'To be confirmed',
    },
    {
      id: 'sec-objective',
      key: 'objective',
      title: '2. Project Objective',
      content: metadata.objective || 'To be confirmed',
      sourceTag: metadata.objective && metadata.objective !== 'To be confirmed' ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-audience',
      key: 'audience',
      title: '3. Target Audience',
      content: metadata.targetAudience || 'To be confirmed',
      sourceTag: metadata.targetAudience && metadata.targetAudience !== 'To be confirmed' ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-scope',
      key: 'confirmed_scope',
      title: '4. Confirmed Project Scope',
      content:
        confirmedReqs.length > 0
          ? confirmedReqs.map((r) => `- [${r.id}] ${r.title}: ${r.description} (Source: "${r.sourceRef.quote}")`).join('\n')
          : 'To be confirmed — no confirmed requirements extracted yet.',
      sourceTag: confirmedReqs.length > 0 ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-pages',
      key: 'pages_screens',
      title: '5. Confirmed Pages & Screens',
      content: listOrTbc(metadata.pagesOrScreens),
      sourceTag: metadata.pagesOrScreens.length > 0 ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-functional',
      key: 'functional',
      title: '6. Functional Requirements',
      content:
        functional.length > 0
          ? functional.map((r) => `- [${r.id}] ${r.title}: ${r.description}`).join('\n')
          : 'To be confirmed',
      sourceTag: functional.length > 0 ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-nonfunctional',
      key: 'non_functional',
      title: '7. Non-Functional Requirements',
      content:
        nonFunctional.length > 0
          ? nonFunctional.map((r) => `- [${r.id}] ${r.title}: ${r.description}`).join('\n')
          : 'To be confirmed',
      sourceTag: nonFunctional.length > 0 ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-design',
      key: 'design',
      title: '8. Design Requirements',
      content:
        design.length > 0
          ? design.map((r) => `- [${r.id}] ${r.title}: ${r.description}`).join('\n')
          : 'To be confirmed',
      sourceTag: design.length > 0 ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-technical',
      key: 'technical',
      title: '9. Technical Requirements',
      content:
        technical.length > 0
          ? technical.map((r) => `- [${r.id}] ${r.title}: ${r.description}`).join('\n')
          : metadata.platformsAndDevices.length > 0 || metadata.integrations.length > 0
            ? [
                metadata.platformsAndDevices.length > 0 ? `Platforms/Devices: ${metadata.platformsAndDevices.join(', ')}` : '',
                metadata.integrations.length > 0 ? `Integrations: ${metadata.integrations.join(', ')}` : '',
              ]
                .filter(Boolean)
                .join('\n')
            : 'To be confirmed',
      sourceTag: technical.length > 0 ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-deliverables',
      key: 'deliverables',
      title: '10. Confirmed Deliverables',
      content:
        deliverables.length > 0
          ? deliverables.map((d) => `- [${d.id} / ${d.requirementId}] ${d.name}: ${d.description}`).join('\n')
          : 'To be confirmed',
      sourceTag: deliverables.length > 0 ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-client-resp',
      key: 'client_responsibilities',
      title: '11. Client Responsibilities',
      content: listOrTbc(metadata.clientResponsibilities),
      sourceTag: metadata.clientResponsibilities.length > 0 ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-freelancer-resp',
      key: 'freelancer_responsibilities',
      title: '12. Freelancer / Delivery Team Responsibilities',
      content: listOrTbc(metadata.freelancerResponsibilities),
      sourceTag: metadata.freelancerResponsibilities.length > 0 ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-budget',
      key: 'budget',
      title: '13. Confirmed Budget',
      content: metadata.budget || 'To be confirmed',
      sourceTag: metadata.budget && metadata.budget !== 'To be confirmed' ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-timeline',
      key: 'timeline',
      title: '14. Confirmed Timeline & Deadline',
      content:
        metadata.deadline !== 'To be confirmed' || metadata.timeline !== 'To be confirmed'
          ? `Deadline: ${metadata.deadline}\nTimeline: ${metadata.timeline}`
          : 'To be confirmed',
      sourceTag:
        metadata.deadline !== 'To be confirmed' || metadata.timeline !== 'To be confirmed'
          ? 'Confirmed'
          : 'To be confirmed',
    },
    {
      id: 'sec-constraints',
      key: 'constraints',
      title: '15. Constraints',
      content: listOrTbc(metadata.constraints),
      sourceTag: metadata.constraints.length > 0 ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-exclusions',
      key: 'exclusions',
      title: '16. Explicit Exclusions',
      content: listOrTbc(metadata.exclusions),
      sourceTag: metadata.exclusions.length > 0 ? 'Confirmed' : 'To be confirmed',
    },
    {
      id: 'sec-dependencies',
      key: 'dependencies',
      title: '17. Dependencies',
      content:
        dependencies.length > 0
          ? dependencies.map((d) => `- ${d.fromLabel} depends on ${d.toLabel} (${d.relationship})`).join('\n')
          : 'To be confirmed',
      sourceTag: dependencies.length > 0 ? 'Mixed' : 'To be confirmed',
    },
    {
      id: 'sec-unresolved',
      key: 'unresolved',
      title: '18. Unresolved Decisions & Open Questions',
      content: unresolvedItems.length > 0 ? unresolvedItems.join('\n') : 'None remaining.',
      sourceTag: unresolvedItems.length > 0 ? 'To be confirmed' : 'Confirmed',
    },
    {
      id: 'sec-acceptance',
      key: 'acceptance_criteria',
      title: '19. Acceptance Criteria',
      content:
        acceptanceCriteria.length > 0
          ? acceptanceCriteria
              .map(
                (ac) =>
                  `- [${ac.id} / ${ac.requirementId}] ${ac.criterion} (${ac.approvedByClient ? 'Client-Approved' : 'Draft — Requires Client Approval'})`
              )
              .join('\n')
          : 'To be confirmed',
      sourceTag: acceptanceCriteria.some((a) => a.approvedByClient) ? 'Mixed' : 'To be confirmed',
    },
    {
      id: 'sec-approval',
      key: 'approval',
      title: '20. Approval Requirements',
      content:
        'Client review and explicit written confirmation of confirmed scope, exclusions, responsibilities, timeline, and acceptance criteria are required prior to implementation.',
      sourceTag: 'To be confirmed',
    },
  ];

  return sections.map((s, idx) => ({ ...s, order: idx + 1 }));
}

export function evaluateProjectReadiness(
  state: ProjectState,
  approvals: ApprovalRecord[],
  currentVersion: number
): ReadinessAssessment {
  const blockers: ReadinessBlocker[] = [];

  const confirmedCount = state.requirements.filter((r) => r.classification === 'CONFIRMED').length;
  const openContradictions = state.contradictions.filter((c) => !c.resolved);
  const openCriticalQuestions = state.questions.filter((q) => !q.answered && q.priority === 'Critical');
  const openImportantQuestions = state.questions.filter((q) => !q.answered && q.priority === 'Important');
  const openCriticalRisks = state.scopeRisks.filter((r) => !r.resolved && r.severity === 'Critical');
  const unresolvedDependencies = state.dependencies.filter((d) => !d.resolved);
  const approvedCriteria = state.acceptanceCriteria.filter((a) => a.approvedByClient);
  const hasCurrentVersionApproval = approvals.some(
    (a) => a.status === 'Approved' && a.version_number === currentVersion
  );

  const checks = [
    {
      area: 'Scope Clarity',
      passed: confirmedCount > 0 && openContradictions.length === 0,
      detail:
        confirmedCount === 0
          ? 'No confirmed requirements exist yet.'
          : openContradictions.length > 0
            ? `${openContradictions.length} unresolved contradiction(s).`
            : `${confirmedCount} confirmed requirement(s) with source evidence.`,
    },
    {
      area: 'Deliverable Clarity',
      passed: state.deliverables.length > 0,
      detail:
        state.deliverables.length > 0
          ? `${state.deliverables.length} confirmed deliverable(s) defined.`
          : 'No confirmed deliverables defined yet.',
    },
    {
      area: 'Responsibilities',
      passed: state.metadata.clientResponsibilities.length > 0 || state.metadata.freelancerResponsibilities.length > 0,
      detail:
        state.metadata.clientResponsibilities.length > 0 || state.metadata.freelancerResponsibilities.length > 0
          ? 'Responsibilities documented.'
          : 'Client and delivery responsibilities are still To be confirmed.',
    },
    {
      area: 'Deadline & Timeline',
      passed: state.metadata.deadline !== 'To be confirmed' || state.metadata.timeline !== 'To be confirmed',
      detail:
        state.metadata.deadline !== 'To be confirmed'
          ? `Deadline: ${state.metadata.deadline}`
          : state.metadata.timeline !== 'To be confirmed'
            ? `Timeline: ${state.metadata.timeline}`
            : 'Deadline and timeline are To be confirmed.',
    },
    {
      area: 'Dependencies',
      passed: unresolvedDependencies.length === 0,
      detail:
        unresolvedDependencies.length === 0
          ? 'No unresolved blocking dependencies.'
          : `${unresolvedDependencies.length} unresolved dependency link(s).`,
    },
    {
      area: 'Acceptance Criteria',
      passed: approvedCriteria.length > 0,
      detail:
        approvedCriteria.length > 0
          ? `${approvedCriteria.length} client-approved criterion/criteria.`
          : 'No client-approved acceptance criteria recorded yet.',
    },
    {
      area: 'Critical Questions',
      passed: openCriticalQuestions.length === 0,
      detail:
        openCriticalQuestions.length === 0
          ? 'All critical clarification questions resolved.'
          : `${openCriticalQuestions.length} unanswered critical question(s).`,
    },
    {
      area: 'ScopeGuard Critical Risks',
      passed: openCriticalRisks.length === 0,
      detail:
        openCriticalRisks.length === 0
          ? 'No unresolved critical scope risks.'
          : `${openCriticalRisks.length} unresolved critical scope risk(s).`,
    },
    {
      area: 'Approval Status',
      passed: hasCurrentVersionApproval,
      detail: hasCurrentVersionApproval
        ? `Version v${currentVersion} has a recorded approval event.`
        : `Version v${currentVersion} has not been approved yet.`,
    },
  ];

  if (confirmedCount === 0) {
    blockers.push({
      id: 'BLK-SCOPE',
      area: 'Scope Clarity',
      reason: 'No confirmed requirements exist in the brief.',
      severity: 'Critical',
    });
  }
  for (const c of openContradictions) {
    blockers.push({
      id: `BLK-${c.id}`,
      area: 'Contradiction',
      reason: `Unresolved contradiction: ${c.title}`,
      severity: 'Critical',
    });
  }
  for (const q of openCriticalQuestions) {
    blockers.push({
      id: `BLK-${q.id}`,
      area: 'Critical Question',
      reason: q.question,
      severity: 'Critical',
    });
  }
  for (const r of openCriticalRisks) {
    blockers.push({
      id: `BLK-${r.id}`,
      area: 'ScopeGuard Risk',
      reason: `Unresolved critical risk: ${r.title}`,
      severity: 'Critical',
    });
  }
  if (!hasCurrentVersionApproval) {
    blockers.push({
      id: 'BLK-APPROVAL',
      area: 'Approval Status',
      reason: `Brief version v${currentVersion} requires a recorded human approval event.`,
      severity: 'Critical',
    });
  }
  if (state.deliverables.length === 0) {
    blockers.push({
      id: 'BLK-DELIV',
      area: 'Deliverable Clarity',
      reason: 'No confirmed deliverables have been established.',
      severity: 'Important',
    });
  }
  if (state.metadata.deadline === 'To be confirmed' && state.metadata.timeline === 'To be confirmed') {
    blockers.push({
      id: 'BLK-DEADLINE',
      area: 'Deadline & Timeline',
      reason: 'Project deadline/timeline is still To be confirmed.',
      severity: 'Important',
    });
  }
  if (approvedCriteria.length === 0) {
    blockers.push({
      id: 'BLK-ACCEPT',
      area: 'Acceptance Criteria',
      reason: 'Acceptance criteria require client approval.',
      severity: 'Important',
    });
  }
  if (openImportantQuestions.length > 0) {
    blockers.push({
      id: 'BLK-IMP-Q',
      area: 'Important Questions',
      reason: `${openImportantQuestions.length} important clarification question(s) remain unanswered.`,
      severity: 'Important',
    });
  }

  let status: ReadinessAssessment['status'] = 'READY';
  const hasCriticalBlocker = blockers.some((b) => b.severity === 'Critical');
  if (confirmedCount === 0 || openContradictions.length > 0 || openCriticalQuestions.length > 0 || openCriticalRisks.length > 0) {
    status = 'NOT READY';
  } else if (hasCriticalBlocker || blockers.length > 0) {
    status = 'NEEDS CLARIFICATION';
  }

  return { status, checks, blockers };
}

/**
 * Deterministic Quality Lab audit checks (paired with optional AI second-stage audit)
 * so unsupported claims manually typed into an edited brief are always caught.
 */
export function runDeterministicQualityAudit(
  originalRequest: string,
  state: ProjectState,
  approvedClientAnswers: string[]
): AuditFinding[] {
  const findings: AuditFinding[] = [];
  let seq = 1;
  const sourceCorpus = `${originalRequest}\n${approvedClientAnswers.join('\n')}`.toLowerCase();

  // 1. Check edited brief sections for concrete numeric/feature claims not grounded in source corpus
  const checkSections = state.briefSections.filter(
    (s) => s.key !== 'unresolved' && s.key !== 'approval'
  );

  for (const sec of checkSections) {
    const content = sec.content.trim();
    if (!content || content.toLowerCase() === 'to be confirmed' || content.toLowerCase().startsWith('to be confirmed')) {
      continue;
    }

    // Detect vague adjectives left inside finalized brief sections
    const vagueFound = scanDeterministicAmbiguities(content, []);
    for (const v of vagueFound) {
      findings.push({
        id: `AUD-${String(seq++).padStart(3, '0')}`,
        finding: `Vague phrasing "${v.phrase}" in "${sec.title}"`,
        severity: 'Medium',
        source: sec.title,
        explanation: v.whyAmbiguous,
        suggestedCorrection: `Replace "${v.phrase}" with specific, measurable requirements or move to Unresolved Decisions.`,
        resolved: false,
      });
    }

    // Check individual bullet/line claims inside edited brief sections for unsupported assertions
    const lines = content
      .split('\n')
      .map((l) => l.replace(/^[-*•]\s*/, '').trim())
      .filter((l) => l.length > 12 && !l.toLowerCase().includes('to be confirmed'));

    for (const line of lines) {
      // Skip lines that explicitly cite a known requirement ID or Source quote
      if (/\[REQ-\d+\]|\[DLV-\d+\]|\[ACC-\d+\]|\[CLQ-\d+\]/.test(line)) continue;

      // Extract significant content words (length >= 5) from the edited line
      const words = line
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 5 && !['should', 'shall', 'about', 'there', 'which', 'these', 'those', 'their', 'where', 'confirmed', 'client', 'project', 'system', 'website', 'application'].includes(w));

      if (words.length >= 2) {
        const matchedWords = words.filter((w) => sourceCorpus.includes(w));
        const ratio = matchedWords.length / words.length;
        if (ratio < 0.35) {
          findings.push({
            id: `AUD-${String(seq++).padStart(3, '0')}`,
            finding: `Potentially unsupported statement in "${sec.title}"`,
            severity: 'Critical',
            source: `${sec.title}: "${line.slice(0, 120)}"`,
            explanation: 'This statement in the edited brief does not appear to match wording in the original client request or recorded client clarification answers.',
            suggestedCorrection: 'Either link a verified client clarification response supporting this claim, mark it "To be confirmed", or remove the unverified assumption.',
            resolved: false,
          });
        }
      }
    }
  }

  // 2. Check unresolved contradictions
  for (const c of state.contradictions.filter((x) => !x.resolved)) {
    findings.push({
      id: `AUD-${String(seq++).padStart(3, '0')}`,
      finding: `Unresolved contradiction: ${c.title}`,
      severity: 'Critical',
      source: `"${c.sourceQuoteA}" vs "${c.sourceQuoteB}"`,
      explanation: c.explanation,
      suggestedCorrection: 'Obtain written client clarification before locking scope.',
      resolved: false,
    });
  }

  // 3. Check missing category decisions
  const categoryItems = CATEGORY_CHECKLISTS[state.metadata.category] ?? [];
  if (categoryItems.length > 0 && state.missingDecisions.filter((m) => !m.resolved).length > 0) {
    const unresolvedCount = state.missingDecisions.filter((m) => !m.resolved).length;
    findings.push({
      id: `AUD-${String(seq++).padStart(3, '0')}`,
      finding: `${unresolvedCount} missing project decision(s) remain open`,
      severity: 'High',
      source: `${state.metadata.category} Checklist`,
      explanation: 'Important category-specific decisions have not been confirmed by the client.',
      suggestedCorrection: 'Send the generated clarification questions to the client and record answers in the Clarification Workspace.',
      resolved: false,
    });
  }

  // 4. Check acceptance criteria lacking client approval
  const draftCriteria = state.acceptanceCriteria.filter((a) => !a.approvedByClient);
  if (draftCriteria.length > 0) {
    findings.push({
      id: `AUD-${String(seq++).padStart(3, '0')}`,
      finding: `${draftCriteria.length} acceptance criterion/criteria still awaiting client approval`,
      severity: 'Medium',
      source: 'Acceptance Criteria',
      explanation: 'AI-drafted or edited acceptance criteria must be explicitly reviewed and approved before project kickoff.',
      suggestedCorrection: 'Review each draft criterion and mark approved only after client confirmation.',
      resolved: false,
    });
  }

  // 5. Check lost original confirmed requirements
  const briefCombined = state.briefSections.map((s) => s.content.toLowerCase()).join('\n');
  for (const req of state.requirements.filter((r) => r.classification === 'CONFIRMED')) {
    const quote = (req.sourceRef.quote ?? '').toLowerCase();
    const titleWords = req.title
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    const hasTitle = titleWords.some((w) => briefCombined.includes(w));
    const hasId = briefCombined.includes(req.id.toLowerCase());
    if (!hasTitle && !hasId && quote && !briefCombined.includes(quote.slice(0, 20))) {
      findings.push({
        id: `AUD-${String(seq++).padStart(3, '0')}`,
        finding: `Confirmed requirement ${req.id} ("${req.title}") may be missing from edited brief`,
        severity: 'High',
        source: `Requirement ${req.id}`,
        explanation: 'A confirmed requirement from the original request is no longer clearly represented in the edited brief sections.',
        suggestedCorrection: `Restore [${req.id}] ${req.title} into the Confirmed Project Scope or relevant brief section.`,
        resolved: false,
      });
    }
  }

  return findings;
}

export function buildAuditReport(findings: AuditFinding[]): AuditReport {
  const critical = findings.filter((f) => f.severity === 'Critical' && !f.resolved).length;
  const high = findings.filter((f) => f.severity === 'High' && !f.resolved).length;
  return {
    id: `AUDRPT-${Date.now()}`,
    runAt: new Date().toISOString(),
    summary:
      findings.length === 0
        ? 'No unsupported claims, contradictions, or missing source traces were flagged in this audit.'
        : `Detected ${findings.length} audit finding(s) (${critical} critical, ${high} high).`,
    disclaimer:
      'Quality Lab verifies source traceability, consistency, and completeness against recorded evidence. A clean audit does not guarantee project delivery outcomes without human review and client sign-off.',
    findings,
  };
}

export function computeScopeDrift(frozenState: ProjectState | null, currentState: ProjectState): {
  hasFrozenBaseline: boolean;
  addedRequirements: string[];
  removedRequirements: string[];
  modifiedRequirements: string[];
  deliverableChanges: string[];
} {
  if (!frozenState) {
    return {
      hasFrozenBaseline: false,
      addedRequirements: [],
      removedRequirements: [],
      modifiedRequirements: [],
      deliverableChanges: [],
    };
  }

  const frozenMap = new Map(frozenState.requirements.map((r) => [r.id, r]));
  const currentMap = new Map(currentState.requirements.map((r) => [r.id, r]));

  const addedRequirements: string[] = [];
  const removedRequirements: string[] = [];
  const modifiedRequirements: string[] = [];

  for (const [id, cur] of currentMap.entries()) {
    const prev = frozenMap.get(id);
    if (!prev) {
      addedRequirements.push(`[${id}] ${cur.title}`);
    } else if (
      prev.classification !== cur.classification ||
      prev.description !== cur.description ||
      prev.title !== cur.title
    ) {
      modifiedRequirements.push(`[${id}] ${cur.title} (${prev.classification} -> ${cur.classification})`);
    }
  }
  for (const [id, prev] of frozenMap.entries()) {
    if (!currentMap.has(id)) {
      removedRequirements.push(`[${id}] ${prev.title}`);
    }
  }

  const frozenDelivs = new Set(frozenState.deliverables.map((d) => `${d.id}:${d.name}`));
  const currentDelivs = new Set(currentState.deliverables.map((d) => `${d.id}:${d.name}`));
  const deliverableChanges: string[] = [];
  for (const d of currentDelivs) {
    if (!frozenDelivs.has(d)) deliverableChanges.push(`Added deliverable: ${d}`);
  }
  for (const d of frozenDelivs) {
    if (!currentDelivs.has(d)) deliverableChanges.push(`Removed deliverable: ${d}`);
  }

  return {
    hasFrozenBaseline: true,
    addedRequirements,
    removedRequirements,
    modifiedRequirements,
    deliverableChanges,
  };
}
