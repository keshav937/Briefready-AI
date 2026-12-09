import {
  CATEGORY_CHECKLISTS,
  type ApprovalRecord,
  type AuditFinding,
  type AuditReport,
  type BriefDnaProfile,
  type BriefSection,
  type ProjectCategory,
  type ProjectState,
  type ReadinessAssessment,
  type ReadinessBlocker,
  type ReadinessScoreBand,
  type ReadinessScoreCategory,
  type ReadinessScoreResult,
  type RiskRadarAssessment,
  type RiskRadarAxis,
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
    assumptions: [],
    intentGaps: [],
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
    definitionOfDoneSpecs: [],
    userStories: [],
    briefSections: [],
    scopeChanges: [],
    changeImpactReports: [],
    whatIfScenarios: [],
    devilAdvocate: [],
    expectationComparison: null,
    terminology: [],
    customRules: [],
    firewallLogs: [],
    lastAuditReport: null,
    multiAgentReview: null,
    timelinePlan: null,
    proposalDocument: null,
    handoffPackage: null,
    meetingNotesHistory: [],
    clientSimSession: null,
    analysisStatus: 'idle',
    lastAnalysisError: null,
    lastAnalysisProvider: null,
    lastAnalysisModel: null,
    lastAnalysisCachedAt: null,
    lastAnalyzedAt: null,
    analysisVersion: 0,
  };

  state.briefSections = buildDefaultBriefSections(state);
  return state;
}

export function hydrateProjectState(raw: Partial<ProjectState>): ProjectState {
  const base = createEmptyProjectState('', raw.metadata?.category ?? 'Other', raw.metadata?.title ?? 'Untitled Project Brief');
  const merged: ProjectState = {
    ...base,
    ...raw,
    metadata: {
      ...base.metadata,
      ...(raw.metadata ?? {}),
    },
    requirements: Array.isArray(raw.requirements) ? raw.requirements : [],
    assumptions: Array.isArray(raw.assumptions) ? raw.assumptions : [],
    intentGaps: Array.isArray(raw.intentGaps) ? raw.intentGaps : [],
    ambiguities: Array.isArray(raw.ambiguities) ? raw.ambiguities : [],
    missingDecisions: Array.isArray(raw.missingDecisions) ? raw.missingDecisions : [],
    contradictions: Array.isArray(raw.contradictions) ? raw.contradictions : [],
    duplicates: Array.isArray(raw.duplicates) ? raw.duplicates : [],
    dependencies: Array.isArray(raw.dependencies) ? raw.dependencies : [],
    scopeRisks: Array.isArray(raw.scopeRisks) ? raw.scopeRisks : [],
    questions: Array.isArray(raw.questions) ? raw.questions : [],
    clientResponseProposals: Array.isArray(raw.clientResponseProposals) ? raw.clientResponseProposals : [],
    deliverables: Array.isArray(raw.deliverables) ? raw.deliverables : [],
    acceptanceCriteria: Array.isArray(raw.acceptanceCriteria) ? raw.acceptanceCriteria : [],
    definitionOfDoneSpecs: Array.isArray(raw.definitionOfDoneSpecs) ? raw.definitionOfDoneSpecs : [],
    userStories: Array.isArray(raw.userStories) ? raw.userStories : [],
    briefSections: Array.isArray(raw.briefSections) && raw.briefSections.length > 0 ? raw.briefSections : base.briefSections,
    scopeChanges: Array.isArray(raw.scopeChanges) ? raw.scopeChanges : [],
    changeImpactReports: Array.isArray(raw.changeImpactReports) ? raw.changeImpactReports : [],
    whatIfScenarios: Array.isArray(raw.whatIfScenarios) ? raw.whatIfScenarios : [],
    devilAdvocate: Array.isArray(raw.devilAdvocate) ? raw.devilAdvocate : [],
    terminology: Array.isArray(raw.terminology) ? raw.terminology : [],
    customRules: Array.isArray(raw.customRules) ? raw.customRules : [],
    firewallLogs: Array.isArray(raw.firewallLogs) ? raw.firewallLogs : [],
    meetingNotesHistory: Array.isArray(raw.meetingNotesHistory) ? raw.meetingNotesHistory : [],
    analysisStatus:
      raw.analysisStatus ??
      (raw.lastAnalyzedAt ? 'completed' : 'idle'),
    lastAnalysisError: raw.lastAnalysisError ?? null,
    lastAnalysisProvider: raw.lastAnalysisProvider ?? null,
    lastAnalysisModel: raw.lastAnalysisModel ?? null,
    lastAnalysisCachedAt: raw.lastAnalysisCachedAt ?? null,
    lastAnalyzedAt: raw.lastAnalyzedAt ?? null,
    analysisVersion: raw.analysisVersion ?? 0,
  };
  return merged;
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

  const score = calculateProjectReadinessScore(state, approvals, currentVersion);

  return { status, checks, blockers, score };
}

function bandFromScore(score: number): ReadinessScoreBand {
  if (score <= 30) return 'Incomplete';
  if (score <= 50) return 'Developing';
  if (score <= 70) return 'Needs Clarification';
  if (score <= 85) return 'Almost Ready';
  return 'Ready to Start';
}

export function calculateProjectReadinessScore(
  state: ProjectState,
  approvals: ApprovalRecord[],
  currentVersion: number
): ReadinessScoreResult {
  const confirmed = state.requirements.filter((r) => r.classification === 'CONFIRMED');
  const unclear = state.requirements.filter((r) => r.classification === 'UNCLEAR');
  const missing = state.requirements.filter((r) => r.classification === 'MISSING');
  const totalReqs = state.requirements.length;

  const isKnown = (val: string | undefined | null) =>
    Boolean(val && val.trim() && !val.trim().toLowerCase().startsWith('to be confirmed') && !val.trim().toLowerCase().startsWith('pending ai'));

  // 1. Objective clarity (0-10)
  const objectiveScore = isKnown(state.metadata.objective)
    ? (isKnown(state.metadata.targetAudience) ? 10 : 7)
    : 1;

  // 2. Requirements completeness (0-10)
  const reqCompletenessScore =
    totalReqs === 0
      ? 0
      : Math.min(
          10,
          Math.round((confirmed.length / Math.max(1, confirmed.length + unclear.length + missing.length)) * 10)
        );

  // 3. Deliverables clarity (0-10)
  const verifiedDelivs = state.deliverables.filter((d) => d.verifiedByUser).length;
  const deliverablesScore =
    state.deliverables.length === 0
      ? 0
      : verifiedDelivs > 0
        ? Math.min(10, 6 + Math.round((verifiedDelivs / state.deliverables.length) * 4))
        : 6;

  // 4. Scope clarity & boundaries (0-10)
  const openCriticalRisks = state.scopeRisks.filter((r) => !r.resolved && r.severity === 'Critical').length;
  const openHighRisks = state.scopeRisks.filter((r) => !r.resolved && r.severity === 'High').length;
  const hasScopeBoundaries = state.metadata.exclusions.length > 0 || state.metadata.clientResponsibilities.length > 0;
  let scopeDefScore = confirmed.length > 0 ? (hasScopeBoundaries ? 9 : 6) : 1;
  scopeDefScore = Math.max(0, scopeDefScore - openCriticalRisks * 3 - openHighRisks);

  // 5. Budget clarity (0-10)
  const budgetScore = isKnown(state.metadata.budget) ? 10 : 0;

  // 6. Timeline clarity (0-10)
  const hasDeadline = isKnown(state.metadata.deadline);
  const hasTimeline = isKnown(state.metadata.timeline);
  const timelineScore = hasDeadline && hasTimeline ? 10 : hasDeadline || hasTimeline ? 7 : 0;

  // 7. Dependencies resolved (0-10)
  const unresolvedDeps = state.dependencies.filter((d) => !d.resolved).length;
  const dependenciesScore =
    state.dependencies.length === 0
      ? confirmed.length > 0 ? 8 : 4
      : Math.max(0, Math.round(((state.dependencies.length - unresolvedDeps) / state.dependencies.length) * 10));

  // 8. Content & assets / responsibilities (0-10)
  const hasContentClarified =
    state.metadata.clientResponsibilities.length > 0 ||
    state.metadata.freelancerResponsibilities.length > 0 ||
    confirmed.some((r) => r.domain === 'Content' || r.domain === 'Design');
  const contentAssetsScore = hasContentClarified ? 8 : confirmed.length > 0 ? 3 : 0;

  // 9. Approval & acceptance criteria (0-10)
  const approvedCriteria = state.acceptanceCriteria.filter((a) => a.approvedByClient).length;
  const hasVersionApproval = approvals.some((a) => a.status === 'Approved' && a.version_number === currentVersion);
  const approvalScore =
    hasVersionApproval && approvedCriteria > 0
      ? 10
      : hasVersionApproval
        ? 7
        : approvedCriteria > 0
          ? 5
          : state.acceptanceCriteria.length > 0
            ? 2
            : 0;

  // 10. Unresolved decisions & contradictions (0-10)
  const openContradictions = state.contradictions.filter((c) => !c.resolved).length;
  const openCriticalQs = state.questions.filter((q) => !q.answered && q.priority === 'Critical').length;
  const openMissing = state.missingDecisions.filter((m) => !m.resolved).length;
  let unresolvedScore = confirmed.length > 0 ? 10 : 2;
  unresolvedScore = Math.max(0, unresolvedScore - openContradictions * 4 - openCriticalQs * 2 - Math.min(4, openMissing));

  const statusTag = (val: number): ReadinessScoreCategory['status'] =>
    val >= 8 ? 'Strong' : val >= 4 ? 'Partial' : 'Missing';

  const categories: ReadinessScoreCategory[] = [
    {
      key: 'objectiveClarity',
      label: 'Objective Clarity',
      score: objectiveScore,
      maxScore: 10,
      status: statusTag(objectiveScore),
      detail: isKnown(state.metadata.objective) ? 'Primary goal is defined.' : 'Project objective needs confirmation.',
    },
    {
      key: 'requirementsCompleteness',
      label: 'Requirements Completeness',
      score: reqCompletenessScore,
      maxScore: 10,
      status: statusTag(reqCompletenessScore),
      detail: `${confirmed.length} confirmed, ${unclear.length} unclear, ${missing.length} missing.`,
    },
    {
      key: 'deliverables',
      label: 'Deliverables Definition',
      score: deliverablesScore,
      maxScore: 10,
      status: statusTag(deliverablesScore),
      detail: `${state.deliverables.length} confirmed deliverable(s) (${verifiedDelivs} user-verified).`,
    },
    {
      key: 'scopeDefinition',
      label: 'Scope & Boundaries',
      score: scopeDefScore,
      maxScore: 10,
      status: statusTag(scopeDefScore),
      detail: hasScopeBoundaries ? 'Exclusions or responsibilities documented.' : 'Explicit exclusions still undefined.',
    },
    {
      key: 'budgetClarity',
      label: 'Budget Clarity',
      score: budgetScore,
      maxScore: 10,
      status: statusTag(budgetScore),
      detail: isKnown(state.metadata.budget) ? state.metadata.budget : 'Budget not confirmed.',
    },
    {
      key: 'timelineClarity',
      label: 'Timeline & Deadline',
      score: timelineScore,
      maxScore: 10,
      status: statusTag(timelineScore),
      detail: hasDeadline ? `Deadline: ${state.metadata.deadline}` : hasTimeline ? state.metadata.timeline : 'Deadline/timeline not confirmed.',
    },
    {
      key: 'dependencies',
      label: 'Dependencies Resolved',
      score: dependenciesScore,
      maxScore: 10,
      status: statusTag(dependenciesScore),
      detail: unresolvedDeps === 0 ? 'No blocking unresolved dependencies.' : `${unresolvedDeps} dependency blocker(s) open.`,
    },
    {
      key: 'contentAssets',
      label: 'Content & Asset Ownership',
      score: contentAssetsScore,
      maxScore: 10,
      status: statusTag(contentAssetsScore),
      detail: hasContentClarified ? 'Responsibility or content ownership noted.' : 'Content/asset provider not clarified.',
    },
    {
      key: 'approvalCriteria',
      label: 'Acceptance & Sign-off',
      score: approvalScore,
      maxScore: 10,
      status: statusTag(approvalScore),
      detail: hasVersionApproval ? `Approved at v${currentVersion}.` : `${approvedCriteria} approved acceptance criterion/criteria.`,
    },
    {
      key: 'unresolvedDecisions',
      label: 'Decisions & Contradictions',
      score: unresolvedScore,
      maxScore: 10,
      status: statusTag(unresolvedScore),
      detail: `${openContradictions} contradiction(s), ${openCriticalQs} critical question(s) open.`,
    },
  ];

  const totalScore = Math.max(0, Math.min(100, categories.reduce((acc, c) => acc + c.score, 0)));
  const band = bandFromScore(totalScore);

  const missingInformation: string[] = [];
  const recommendations: string[] = [];
  if (!isKnown(state.metadata.budget)) {
    missingInformation.push('Confirmed project budget range');
    recommendations.push('Confirm target budget range and payment milestones before estimating final effort.');
  }
  if (!hasDeadline && !hasTimeline) {
    missingInformation.push('Target delivery deadline or phase timeline');
    recommendations.push('Establish a target launch date and client feedback turnaround window.');
  }
  if (openContradictions > 0) {
    missingInformation.push(`${openContradictions} contradictory client statement(s)`);
    recommendations.push('Resolve contradictory statements in writing with the client prior to kickoff.');
  }
  if (openCriticalQs > 0) {
    missingInformation.push(`${openCriticalQs} critical clarification question(s)`);
    recommendations.push('Send top priority clarification questions via the Clarification Center.');
  }
  if (approvedCriteria === 0) {
    missingInformation.push('Client-approved measurable acceptance criteria');
    recommendations.push('Generate Definition of Done criteria and obtain client approval.');
  }
  if (!hasVersionApproval) {
    missingInformation.push(`Formal client/stakeholder approval for brief v${currentVersion}`);
    recommendations.push('Record formal sign-off on Readiness & Approval once critical questions are answered.');
  }
  if (totalReqs === 0) {
    missingInformation.push('Extracted project requirements (run AI Analysis)');
    recommendations.push('Run AI Analysis on the original request to map requirements and risks.');
  }

  const summary =
    totalReqs === 0
      ? 'Brief has not been analyzed yet. Run AI Analysis to evaluate project readiness.'
      : `Readiness Score ${totalScore}/100 (${band}). ${missingInformation.length === 0 ? 'All core clarity checks satisfied.' : `Primary blockers: ${missingInformation.slice(0, 3).join('; ')}.`}`;

  return {
    score: totalScore,
    band,
    summary,
    categories,
    missingInformation,
    recommendations,
  };
}

export function computeScopeRiskMeter(state: ProjectState): number {
  if (state.requirements.length === 0 && state.scopeRisks.length === 0 && state.ambiguities.length === 0) {
    return 0;
  }
  const openCritical = state.scopeRisks.filter((r) => !r.resolved && r.severity === 'Critical').length;
  const openHigh = state.scopeRisks.filter((r) => !r.resolved && r.severity === 'High').length;
  const openMed = state.scopeRisks.filter((r) => !r.resolved && r.severity === 'Medium').length;
  const unclarifiedAmb = state.ambiguities.filter((a) => !a.clarified).length;
  const openCtrs = state.contradictions.filter((c) => !c.resolved).length;
  const noExclusionsPenalty = state.metadata.exclusions.length === 0 ? 12 : 0;

  const raw =
    openCritical * 22 +
    openHigh * 14 +
    openMed * 7 +
    unclarifiedAmb * 6 +
    openCtrs * 15 +
    noExclusionsPenalty;
  return Math.max(5, Math.min(100, raw));
}

export function evaluateRiskRadar(
  state: ProjectState,
  approvals: ApprovalRecord[],
  currentVersion: number
): RiskRadarAssessment {
  const isKnown = (val: string | undefined | null) =>
    Boolean(val && val.trim() && !val.trim().toLowerCase().startsWith('to be confirmed') && !val.trim().toLowerCase().startsWith('pending ai'));

  const openRisks = state.scopeRisks.filter((r) => !r.resolved);
  const openDeps = state.dependencies.filter((d) => !d.resolved);
  const openMissing = state.missingDecisions.filter((m) => !m.resolved);
  const unverifiedAssumptions = (state.assumptions ?? []).filter((a) => a.status === 'unverified');
  const openCritQs = state.questions.filter((q) => !q.answered && q.priority === 'Critical');
  const hasApproval = approvals.some((a) => a.status === 'Approved' && a.version_number === currentVersion);

  const hasBudget = isKnown(state.metadata.budget);
  const hasDeadline = isKnown(state.metadata.deadline) || isKnown(state.metadata.timeline);

  const budgetScore = hasBudget ? 18 : 82;
  const deadlineScore = hasDeadline ? 22 : 78;
  const scopeScore = computeScopeRiskMeter(state);
  const depScore = Math.min(100, openDeps.length * 25 + (state.metadata.integrations.length > 0 && openDeps.length === 0 ? 25 : 10));
  const missingScore = Math.min(100, openMissing.length * 14 + unverifiedAssumptions.length * 10 + openCritQs.length * 12);
  const approvalScore = hasApproval ? 12 : 72;
  const resourceScore =
    state.metadata.clientResponsibilities.length === 0 && state.metadata.freelancerResponsibilities.length === 0
      ? 68
      : openRisks.some((r) => r.category === 'Unclear Responsibilities')
        ? 62
        : 24;

  const toLevel = (s: number): 'Critical' | 'High' | 'Medium' | 'Low' =>
    s >= 75 ? 'Critical' : s >= 55 ? 'High' : s >= 30 ? 'Medium' : 'Low';
  const toLikelihood = (s: number): 'High' | 'Medium' | 'Low' =>
    s >= 65 ? 'High' : s >= 35 ? 'Medium' : 'Low';

  const axes: RiskRadarAxis[] = [
    {
      category: 'Budget Risk',
      score: budgetScore,
      severity: toLevel(budgetScore),
      likelihood: toLikelihood(budgetScore),
      evidence: hasBudget ? `Confirmed budget: ${state.metadata.budget}` : 'Budget is currently "To be confirmed".',
      explanation: hasBudget ? 'Budget bounds are explicitly stated.' : 'Missing budget threshold increases risk of scope-to-price mismatch.',
      mitigation: 'Confirm budget range and milestone payment schedule prior to work.',
      status: hasBudget ? 'Mitigated' : 'Confirmed Risk',
    },
    {
      category: 'Deadline Risk',
      score: deadlineScore,
      severity: toLevel(deadlineScore),
      likelihood: toLikelihood(deadlineScore),
      evidence: hasDeadline ? `Deadline: ${state.metadata.deadline}` : 'No target date or milestone timeline stated.',
      explanation: hasDeadline ? 'Timeline expectation exists.' : 'Undefined deadlines often lead to rushed delivery or unspoken urgency disputes.',
      mitigation: 'Agree on calendar milestones and client feedback SLA.',
      status: hasDeadline ? 'Mitigated' : 'Confirmed Risk',
    },
    {
      category: 'Scope Risk',
      score: scopeScore,
      severity: toLevel(scopeScore),
      likelihood: toLikelihood(scopeScore),
      evidence: `${openRisks.length} open ScopeGuard risk(s), ${state.ambiguities.filter((a) => !a.clarified).length} unclarified phrase(s).`,
      explanation: 'Open-ended wording, undefined exclusions, or contradictions create scope creep exposure.',
      mitigation: 'Lock explicit exclusions, revision limits, and freeze approved scope baseline.',
      status: scopeScore <= 25 ? 'Mitigated' : openRisks.length > 0 ? 'Confirmed Risk' : 'Speculative Warning',
    },
    {
      category: 'Technical Dependency Risk',
      score: depScore,
      severity: toLevel(depScore),
      likelihood: toLikelihood(depScore),
      evidence: `${openDeps.length} unresolved dependency edge(s); ${state.metadata.integrations.length} integration(s) noted.`,
      explanation: 'External APIs, hosting credentials, or sequential dependencies can block engineering progress.',
      mitigation: 'Verify API credentials, sandbox access, and hosting ownership early.',
      status: openDeps.length > 0 ? 'Confirmed Risk' : state.metadata.integrations.length > 0 ? 'Speculative Warning' : 'Mitigated',
    },
    {
      category: 'Missing Information Risk',
      score: missingScore,
      severity: toLevel(missingScore),
      likelihood: toLikelihood(missingScore),
      evidence: `${openMissing.length} missing decision(s), ${unverifiedAssumptions.length} unverified assumption(s).`,
      explanation: 'Unanswered decisions force developers to guess edge cases.',
      mitigation: 'Send prioritized clarification questions and convert responses via Review First.',
      status: openMissing.length > 0 || openCritQs.length > 0 ? 'Confirmed Risk' : 'Mitigated',
    },
    {
      category: 'Approval Risk',
      score: approvalScore,
      severity: toLevel(approvalScore),
      likelihood: toLikelihood(approvalScore),
      evidence: hasApproval ? `Approved at v${currentVersion}` : 'No formal brief approval recorded for current version.',
      explanation: 'Starting implementation without written client sign-off leaves deliverables disputable.',
      mitigation: 'Obtain client approval on brief sections and Definition of Done criteria.',
      status: hasApproval ? 'Mitigated' : 'Confirmed Risk',
    },
    {
      category: 'Resource Availability Risk',
      score: resourceScore,
      severity: toLevel(resourceScore),
      likelihood: toLikelihood(resourceScore),
      evidence: state.metadata.clientResponsibilities.length > 0
        ? `Client responsibilities documented (${state.metadata.clientResponsibilities.length}).`
        : 'Client content/asset & review responsibilities are unassigned.',
      explanation: 'Unassigned content, branding assets, or client stakeholder availability commonly stalls delivery.',
      mitigation: 'Assign explicit client vs delivery responsibilities and review turnaround times.',
      status: resourceScore >= 60 ? 'Speculative Warning' : 'Mitigated',
    },
  ];

  const overallRiskScore = Math.round(axes.reduce((s, a) => s + a.score, 0) / axes.length);
  const overallLevel: RiskRadarAssessment['overallLevel'] =
    overallRiskScore >= 70 ? 'Critical' : overallRiskScore >= 50 ? 'Elevated' : overallRiskScore >= 30 ? 'Moderate' : 'Low';

  return {
    overallRiskScore,
    overallLevel,
    axes,
    evaluatedAt: new Date().toISOString(),
  };
}

export function computeBriefDna(
  state: ProjectState,
  readinessScore: number,
  scopeRiskScore: number
): BriefDnaProfile {
  const totalReqs = state.requirements.length;
  const confirmed = state.requirements.filter((r) => r.classification === 'CONFIRMED').length;
  const unclear = state.requirements.filter((r) => r.classification === 'UNCLEAR').length;

  const complexity = Math.min(
    100,
    Math.round(totalReqs * 8 + state.metadata.integrations.length * 14 + state.metadata.userRoles.length * 10 + (state.metadata.platformsAndDevices.length * 8))
  );
  const scopeBreadth = Math.min(
    100,
    Math.round(state.deliverables.length * 12 + state.metadata.pagesOrScreens.length * 8 + totalReqs * 5)
  );
  const clarity =
    totalReqs === 0
      ? 0
      : Math.max(0, Math.min(100, Math.round((confirmed / Math.max(1, totalReqs)) * 100 - unclear * 4)));
  const dependencyDensity = Math.min(
    100,
    Math.round(state.dependencies.length * 18 + state.metadata.integrations.length * 15)
  );

  const dimensions: BriefDnaProfile['dimensions'] = [
    { axis: 'Complexity', score: complexity, detail: `${totalReqs} requirements, ${state.metadata.integrations.length} integrations` },
    { axis: 'Scope Breadth', score: scopeBreadth, detail: `${state.deliverables.length} deliverables, ${state.metadata.pagesOrScreens.length} screens/pages` },
    { axis: 'Clarity', score: clarity, detail: `${confirmed} confirmed of ${totalReqs} total items` },
    { axis: 'Risk Exposure', score: scopeRiskScore, detail: `${state.scopeRisks.filter((r) => !r.resolved).length} open risks` },
    { axis: 'Dependency Density', score: dependencyDensity, detail: `${state.dependencies.length} mapped dependency links` },
    { axis: 'Completeness', score: readinessScore, detail: `Overall readiness score ${readinessScore}/100` },
  ];

  const signatureLabel =
    readinessScore >= 80 && scopeRiskScore <= 30
      ? 'High-Clarity Execution Spec'
      : complexity >= 65 && clarity < 50
        ? 'High-Complexity Discovery Needed'
        : scopeRiskScore >= 60
          ? 'Risk-Sensitive Scope'
          : 'Structured Clarification Active';

  const fingerprintHash = `${complexity.toString(16).padStart(2, '0')}-${scopeBreadth.toString(16).padStart(2, '0')}-${clarity.toString(16).padStart(2, '0')}-${scopeRiskScore.toString(16).padStart(2, '0')}-${dependencyDensity.toString(16).padStart(2, '0')}-${readinessScore.toString(16).padStart(2, '0')}`.toUpperCase();

  return { dimensions, signatureLabel, fingerprintHash };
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
