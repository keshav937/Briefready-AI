import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import http from 'node:http';
import { z } from 'zod';
import { resetDbForTests } from '../server/db.ts';
import {
  enforceAssumptionFirewall,
  scanDeterministicAssumptions,
  scanDeterministicIntentGaps,
} from '../server/assumptionFirewall.ts';
import {
  AiServiceError,
  clearAiRuntimeCachesForTests,
  executeAiRequest,
  getAiStatusSummary,
  PRIMARY_GEMINI_MODEL,
  setAiTransportForTests,
  type AiTransport,
} from '../server/aiProvider.ts';
import {
  buildAuditReport,
  buildDefaultBriefSections,
  calculateProjectReadinessScore,
  computeBriefDna,
  computeScopeRiskMeter,
  createEmptyProjectState,
  evaluateProjectReadiness,
  evaluateRiskRadar,
  hydrateProjectState,
  runDeterministicQualityAudit,
} from '../server/readiness.ts';
import { createApiApp } from '../server/routes.ts';
import type { ApprovalRecord, FullProject, ProjectState } from '../src/types/briefready.ts';

function startTestServer() {
  const app = createApiApp();
  const server = http.createServer(app);
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

describe('BriefReady Core Engines & Security Verification', () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    resetDbForTests(':memory:');
    clearAiRuntimeCachesForTests();
  });

  afterEach(() => {
    clearAiRuntimeCachesForTests();
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
  });

  it('Test 1: Vague request flags "modern" and "quickly" as ambiguous and blocks invented budgets/deadlines', () => {
    const reqText = 'Build a modern website quickly.';
    const state = createEmptyProjectState(reqText, 'Website development', 'Vague Test');
    // Simulate an aggressive AI trying to invent budget & deadline & unverified confirmed requirement
    state.metadata.budget = '$5,000';
    state.metadata.deadline = 'Next month';
    state.requirements.push({
      id: 'REQ-001',
      title: 'Blog CMS',
      description: 'Include a full blog management system.',
      domain: 'Functional',
      classification: 'CONFIRMED',
      lifecycleStatus: 'Approved',
      evidenceStrength: 'Strong',
      sourceRef: {
        id: 'SRC-001',
        quote: 'Build a blog CMS with categories',
        sentence: null,
        startIndex: null,
        endIndex: null,
        sourceType: 'original_request',
        sourceLabel: 'Original Request',
      },
      explanation: 'Test',
      whyItMatters: 'Test',
      suggestedQuestion: null,
      relatedIds: [],
      priority: 'High',
      priorityProposedByAi: true,
      priorityBasis: 'Test',
      completenessMissing: [],
      testabilityNote: null,
      feasibilityNote: null,
      atomicitySuggestion: null,
      isAiSuggestion: false,
    });

    const firewalled = enforceAssumptionFirewall(reqText, state);

    // Ambiguities detected deterministically
    const phrases = firewalled.ambiguities.map((a) => a.phrase.toLowerCase());
    expect(phrases).toContain('modern');
    expect(phrases).toContain('quickly');

    // Invented budget & deadline blocked by Assumption Firewall
    expect(firewalled.metadata.budget).toBe('To be confirmed');
    expect(firewalled.metadata.deadline).toBe('To be confirmed');

    // Fabricated CONFIRMED requirement downgraded & never auto-approved
    expect(firewalled.requirements[0]?.classification).toBe('MISSING');
    expect(firewalled.requirements[0]?.sourceRef.quote).toBeNull();
    expect(firewalled.requirements[0]?.lifecycleStatus).not.toBe('Approved');
    expect(firewalled.firewallLogs.length).toBeGreaterThanOrEqual(3);
  });

  it('Test 2: Detailed request preserves verbatim source citations and deadline', () => {
    const reqText =
      'Build a five-page company website with Home, About, Services, Portfolio and Contact pages. The client will provide the content. Delivery is required by 30 January 2027.';
    const state = createEmptyProjectState(reqText, 'Website development', 'Company Website');
    state.metadata.deadline = '30 January 2027';
    state.requirements.push({
      id: 'REQ-001',
      title: 'Five-page website structure',
      description: 'Home, About, Services, Portfolio and Contact pages.',
      domain: 'Pages & Screens',
      classification: 'CONFIRMED',
      lifecycleStatus: 'Extracted',
      evidenceStrength: 'Strong',
      sourceRef: {
        id: 'SRC-001',
        quote: 'five-page company website with Home, About, Services, Portfolio and Contact pages',
        sentence: null,
        startIndex: null,
        endIndex: null,
        sourceType: 'original_request',
        sourceLabel: 'Original Request',
      },
      explanation: 'Explicitly named in request.',
      whyItMatters: 'Defines page scope.',
      suggestedQuestion: null,
      relatedIds: [],
      priority: 'Critical',
      priorityProposedByAi: true,
      priorityBasis: 'Core scope',
      completenessMissing: [],
      testabilityNote: null,
      feasibilityNote: null,
      atomicitySuggestion: null,
      isAiSuggestion: false,
    });

    const firewalled = enforceAssumptionFirewall(reqText, state);
    expect(firewalled.metadata.deadline).toBe('30 January 2027');
    expect(firewalled.requirements[0]?.classification).toBe('CONFIRMED');
    expect(firewalled.requirements[0]?.evidenceStrength).toBe('Strong');
    expect(firewalled.requirements[0]?.sourceRef.startIndex).not.toBeNull();
  });

  it('Test 3: Contradictory request detects conflicting page counts and preserves both statements', () => {
    const reqText = 'The website must contain exactly three pages. It must also have five separate pages.';
    const state = createEmptyProjectState(reqText, 'Website development', 'Contradiction Test');
    const firewalled = enforceAssumptionFirewall(reqText, state);

    expect(firewalled.contradictions.length).toBeGreaterThanOrEqual(1);
    const ctr = firewalled.contradictions[0]!;
    expect(ctr.sourceQuoteA).toContain('three pages');
    expect(ctr.sourceQuoteB).toContain('five separate pages');
  });

  it('Test 4: Duplicate requirement detector flags semantic overlap between mobile devices and smartphones', () => {
    const reqText = 'The website must work on mobile devices. It should also support smartphones.';
    const state = createEmptyProjectState(reqText, 'Website development', 'Duplicate Test');
    state.requirements.push(
      {
        id: 'REQ-001',
        title: 'Mobile device support',
        description: 'The website must work on mobile devices.',
        domain: 'Non-Functional',
        classification: 'CONFIRMED',
        lifecycleStatus: 'Extracted',
        evidenceStrength: 'Strong',
        sourceRef: {
          id: 'SRC-001',
          quote: 'The website must work on mobile devices.',
          sentence: null,
          startIndex: null,
          endIndex: null,
          sourceType: 'original_request',
          sourceLabel: 'Original Request',
        },
        explanation: 'Stated.',
        whyItMatters: 'Compatibility',
        suggestedQuestion: null,
        relatedIds: [],
        priority: 'High',
        priorityProposedByAi: true,
        priorityBasis: 'Core',
        completenessMissing: [],
        testabilityNote: null,
        feasibilityNote: null,
        atomicitySuggestion: null,
        isAiSuggestion: false,
      },
      {
        id: 'REQ-002',
        title: 'Smartphone compatibility',
        description: 'It should also support smartphones.',
        domain: 'Non-Functional',
        classification: 'CONFIRMED',
        lifecycleStatus: 'Extracted',
        evidenceStrength: 'Strong',
        sourceRef: {
          id: 'SRC-002',
          quote: 'It should also support smartphones.',
          sentence: null,
          startIndex: null,
          endIndex: null,
          sourceType: 'original_request',
          sourceLabel: 'Original Request',
        },
        explanation: 'Stated.',
        whyItMatters: 'Compatibility',
        suggestedQuestion: null,
        relatedIds: [],
        priority: 'High',
        priorityProposedByAi: true,
        priorityBasis: 'Core',
        completenessMissing: [],
        testabilityNote: null,
        feasibilityNote: null,
        atomicitySuggestion: null,
        isAiSuggestion: false,
      }
    );

    const firewalled = enforceAssumptionFirewall(reqText, state);
    expect(firewalled.duplicates.length).toBeGreaterThanOrEqual(1);
    expect(firewalled.duplicates[0]?.sourceQuoteA).toBe('The website must work on mobile devices.');
    expect(firewalled.duplicates[0]?.sourceQuoteB).toBe('It should also support smartphones.');
  });

  it('Test 5: Scope creep phrases trigger ScopeGuard risks automatically', () => {
    const reqText = 'Build an e-commerce store with unlimited revisions and all integrations included.';
    const state = createEmptyProjectState(reqText, 'E-commerce', 'Scope Creep Test');
    const firewalled = enforceAssumptionFirewall(reqText, state);

    const riskTitles = firewalled.scopeRisks.map((r) => r.title);
    expect(riskTitles.some((t) => t.includes('Unlimited Revisions'))).toBe(true);
    expect(riskTitles.some((t) => t.includes('Integrations'))).toBe(true);
  });

  it('Test 8 & 10: Quality Lab catches unsupported claims introduced into an edited brief', () => {
    const reqText = 'Build a five-page website with Home, About, Services, Portfolio and Contact pages.';
    const state = createEmptyProjectState(reqText, 'Website development', 'Edited Brief');
    state.briefSections = buildDefaultBriefSections(state);

    // User manually types an unsupported claim into Functional Requirements
    const funcSec = state.briefSections.find((s) => s.key === 'functional')!;
    funcSec.content = '- Integrated cryptocurrency payment processing with automated tax filing.';

    const findings = runDeterministicQualityAudit(reqText, state, []);
    const report = buildAuditReport(findings);
    expect(report.findings.some((f) => f.severity === 'Critical' && f.finding.includes('unsupported statement'))).toBe(true);
  });

  it('Readiness Gate remains NOT READY / NEEDS CLARIFICATION until blockers and approvals are resolved', () => {
    const state = createEmptyProjectState('Build a landing page.', 'Website development', 'Readiness Test');
    const notReady = evaluateProjectReadiness(state, [], 1);
    expect(notReady.status).toBe('NOT READY');

    // Add confirmed requirement, deliverable, responsibility, deadline, approved acceptance criterion, and approval
    state.requirements.push({
      id: 'REQ-001',
      title: 'Landing Page',
      description: 'Single landing page.',
      domain: 'Pages & Screens',
      classification: 'CONFIRMED',
      lifecycleStatus: 'Extracted',
      evidenceStrength: 'Strong',
      sourceRef: {
        id: 'SRC-001',
        quote: 'Build a landing page.',
        sentence: 'Build a landing page.',
        startIndex: 0,
        endIndex: 21,
        sourceType: 'original_request',
        sourceLabel: 'Original Request',
      },
      explanation: 'Confirmed',
      whyItMatters: 'Core',
      suggestedQuestion: null,
      relatedIds: [],
      priority: 'High',
      priorityProposedByAi: false,
      priorityBasis: 'Confirmed',
      completenessMissing: [],
      testabilityNote: null,
      feasibilityNote: null,
      atomicitySuggestion: null,
      isAiSuggestion: false,
    });
    state.deliverables.push({
      id: 'DLV-001',
      name: 'Landing Page',
      description: 'Deployed page',
      requirementId: 'REQ-001',
      sourceReference: 'Build a landing page.',
      priority: 'High',
      status: 'Pending',
      notes: '',
      verifiedByUser: false,
    });
    state.metadata.clientResponsibilities = ['Provide copy'];
    state.metadata.deadline = '2027-02-01';
    state.acceptanceCriteria.push({
      id: 'ACC-001',
      requirementId: 'REQ-001',
      criterion: 'Landing page renders on desktop and mobile.',
      verificationMethod: 'Browser check',
      unresolvedDetails: [],
      assumptionsNeedingApproval: [],
      approvedByClient: true,
      isAiDraft: false,
    });

    const needsApproval = evaluateProjectReadiness(state, [], 1);
    expect(needsApproval.status).toBe('NEEDS CLARIFICATION');

    const approvals: ApprovalRecord[] = [
      {
        id: 'apr_1',
        project_id: 'prj_1',
        version_number: 1,
        approving_party: 'Client CEO',
        role: 'Client',
        notes: 'Approved',
        status: 'Approved',
        created_at: new Date().toISOString(),
      },
    ];
    const ready = evaluateProjectReadiness(state, approvals, 1);
    expect(ready.status).toBe('READY');
    expect(ready.blockers.length).toBe(0);
  });

  it('Test 9: API Authentication, Persistence, Version Restore, Approval, and Cross-User Data Isolation', async () => {
    const { server, baseUrl } = await startTestServer();
    try {
      // Unauthenticated request rejected
      const unauth = await fetch(`${baseUrl}/api/projects`);
      expect(unauth.status).toBe(401);

      // Register User A
      const regA = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'alice@example.com',
          name: 'Alice',
          password: 'Password123!',
        }),
      });
      expect(regA.status).toBe(201);
      const dataA = (await regA.json()) as { token: string; recoveryCode: string };
      expect(dataA.recoveryCode).toMatch(/^BR-/);

      // Register User B
      const regB = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'bob@example.com',
          name: 'Bob',
          password: 'Password123!',
        }),
      });
      expect(regB.status).toBe(201);
      const dataB = (await regB.json()) as { token: string };

      // User A creates a project
      const createRes = await fetch(`${baseUrl}/api/projects`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dataA.token}`,
        },
        body: JSON.stringify({
          title: 'Alice Private Brief',
          category: 'Website development',
          original_request: 'Build a five-page company website.',
        }),
      });
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as { project: { id: string; state: ProjectState } };
      const projectId = created.project.id;

      // User B CANNOT access, update, or delete User A's project
      const bobGet = await fetch(`${baseUrl}/api/projects/${projectId}`, {
        headers: { Authorization: `Bearer ${dataB.token}` },
      });
      expect(bobGet.status).toBe(404);

      const bobDelete = await fetch(`${baseUrl}/api/projects/${projectId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${dataB.token}` },
      });
      expect(bobDelete.status).toBe(404);

      // User A edits brief and saves a version snapshot
      const editedState: ProjectState = {
        ...created.project.state,
        briefSections: created.project.state.briefSections.map((s) =>
          s.key === 'objective' ? { ...s, content: 'Updated verified objective' } : s
        ),
      };
      const patchRes = await fetch(`${baseUrl}/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dataA.token}`,
        },
        body: JSON.stringify({
          state: editedState,
          saveVersionLabel: 'Edited Objective v2',
        }),
      });
      expect(patchRes.status).toBe(200);
      const patched = (await patchRes.json()) as { project: { current_version: number; state: ProjectState; versions: Array<{ id: string; version_number: number }> } };
      expect(patched.project.current_version).toBe(2);
      expect(patched.project.state.briefSections.find((s) => s.key === 'objective')?.content).toBe(
        'Updated verified objective'
      );

      // Record approval & freeze scope
      const freezeRes = await fetch(`${baseUrl}/api/projects/${projectId}/freeze`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${dataA.token}` },
      });
      expect(freezeRes.status).toBe(200);

      const apprRes = await fetch(`${baseUrl}/api/projects/${projectId}/approvals`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dataA.token}`,
        },
        body: JSON.stringify({
          approvingParty: 'Client Owner',
          role: 'Sponsor',
          status: 'Approved',
          notes: 'Approved v2',
        }),
      });
      expect(apprRes.status).toBe(201);
      const approvedData = (await apprRes.json()) as { project: { status: string; approvals: unknown[] } };
      expect(approvedData.project.status).toBe('Approved');
      expect(approvedData.project.approvals.length).toBe(1);

      // Restore v1
      const v1 = patched.project.versions.find((v) => v.version_number === 1)!;
      const restoreRes = await fetch(`${baseUrl}/api/projects/${projectId}/restore-version`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dataA.token}`,
        },
        body: JSON.stringify({ versionId: v1.id }),
      });
      expect(restoreRes.status).toBe(200);
      const restored = (await restoreRes.json()) as { project: { current_version: number } };
      expect(restored.project.current_version).toBe(3);

      // Reset password using Recovery Code
      const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'alice@example.com',
          tokenOrRecoveryCode: dataA.recoveryCode,
          newPassword: 'NewPassword456!',
        }),
      });
      expect(resetRes.status).toBe(200);

      // Verify recentActivity feed returned on GET /api/projects
      const loginAgain = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'alice@example.com', password: 'NewPassword456!' }),
      });
      const loginData = (await loginAgain.json()) as { token: string };
      const listRes = await fetch(`${baseUrl}/api/projects`, {
        headers: { Authorization: `Bearer ${loginData.token}` },
      });
      expect(listRes.status).toBe(200);
      const listJson = (await listRes.json()) as { projects: unknown[]; recentActivity: Array<{ action: string }> };
      expect(listJson.projects.length).toBe(1);
      expect(listJson.recentActivity.length).toBeGreaterThanOrEqual(3);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('Test 10: Assumption Firewall blocks AI auto-approval but preserves human Approved/Verified lifecycle updates', () => {
    const reqText = 'Build a five-page website with Home, About, Services, Portfolio and Contact pages.';
    const state = createEmptyProjectState(reqText, 'Website development', 'Lifecycle Test');
    state.requirements.push({
      id: 'REQ-001',
      title: 'Five-page website',
      description: 'Includes Home, About, Services, Portfolio and Contact pages.',
      domain: 'Pages & Screens',
      classification: 'CONFIRMED',
      lifecycleStatus: 'Approved',
      evidenceStrength: 'Strong',
      sourceRef: {
        id: 'SRC-001',
        quote: 'five-page website with Home, About, Services, Portfolio and Contact pages',
        sentence: null,
        startIndex: null,
        endIndex: null,
        sourceType: 'original_request',
        sourceLabel: 'Original Request',
      },
      explanation: 'Confirmed',
      whyItMatters: 'Core',
      suggestedQuestion: null,
      relatedIds: [],
      priority: 'Critical',
      priorityProposedByAi: false,
      priorityBasis: 'Confirmed',
      completenessMissing: [],
      testabilityNote: null,
      feasibilityNote: null,
      atomicitySuggestion: null,
      isAiSuggestion: false,
    });

    const aiPass = enforceAssumptionFirewall(reqText, structuredClone(state), [], { isAiPass: true });
    expect(aiPass.requirements[0]?.lifecycleStatus).toBe('Extracted');

    const humanPass = enforceAssumptionFirewall(reqText, structuredClone(state), [], { isAiPass: false });
    expect(humanPass.requirements[0]?.lifecycleStatus).toBe('Approved');
  });
});

describe('Deterministic Intelligence Engines (Readiness, Risk Radar, Brief DNA, Assumptions, Intent Gaps)', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  it('computes 0-100 Readiness Score across 10 categories with accurate band transitions', () => {
    const emptyState = createEmptyProjectState('Build an app.', 'SaaS platforms', 'Empty');
    const emptyScore = calculateProjectReadinessScore(emptyState, [], 1);
    expect(emptyScore.score).toBeGreaterThanOrEqual(0);
    expect(emptyScore.score).toBeLessThanOrEqual(30);
    expect(emptyScore.band).toBe('Incomplete');
    expect(emptyScore.categories).toHaveLength(10);

    const richState = createEmptyProjectState('Build SaaS app with billing.', 'SaaS platforms', 'Rich');
    richState.metadata.objective = 'Launch multi-tenant billing portal';
    richState.metadata.targetAudience = 'SMB Finance Teams';
    richState.metadata.budget = '$15,000 - $20,000';
    richState.metadata.deadline = '2027-03-15';
    richState.metadata.timeline = '8 weeks';
    richState.metadata.exclusions = ['Native mobile app'];
    richState.metadata.clientResponsibilities = ['Provide brand assets'];
    richState.requirements.push({
      id: 'REQ-001',
      title: 'Stripe Billing Portal',
      description: 'Subscription billing management.',
      domain: 'Functional',
      classification: 'CONFIRMED',
      lifecycleStatus: 'Approved',
      evidenceStrength: 'Strong',
      sourceRef: {
        id: 'SRC-001',
        quote: 'Build SaaS app with billing.',
        sentence: 'Build SaaS app with billing.',
        startIndex: 0,
        endIndex: 28,
        sourceType: 'original_request',
        sourceLabel: 'Original Request',
      },
      explanation: 'Stated',
      whyItMatters: 'Core',
      suggestedQuestion: null,
      relatedIds: [],
      priority: 'Critical',
      priorityProposedByAi: false,
      priorityBasis: 'Confirmed',
      completenessMissing: [],
      testabilityNote: null,
      feasibilityNote: null,
      atomicitySuggestion: null,
      isAiSuggestion: false,
    });
    richState.deliverables.push({
      id: 'DLV-001',
      name: 'Billing Portal',
      description: 'Live web billing app',
      requirementId: 'REQ-001',
      sourceReference: 'Build SaaS app with billing.',
      priority: 'Critical',
      status: 'Pending',
      notes: '',
      verifiedByUser: true,
    });
    richState.acceptanceCriteria.push({
      id: 'ACC-001',
      requirementId: 'REQ-001',
      criterion: 'Users can subscribe and cancel plans.',
      verificationMethod: 'E2E checkout test',
      unresolvedDetails: [],
      assumptionsNeedingApproval: [],
      approvedByClient: true,
      isAiDraft: false,
    });
    const approvals: ApprovalRecord[] = [
      {
        id: 'apr_1',
        project_id: 'prj_1',
        version_number: 1,
        approving_party: 'CFO',
        role: 'Sponsor',
        notes: 'Signed off',
        status: 'Approved',
        created_at: new Date().toISOString(),
      },
    ];
    const readyScore = calculateProjectReadinessScore(richState, approvals, 1);
    expect(readyScore.score).toBeGreaterThanOrEqual(86);
    expect(readyScore.band).toBe('Ready to Start');
    expect(readyScore.missingInformation).toHaveLength(0);
  });

  it('evaluates 7-axis Risk Radar, Scope Risk Meter, and 6-axis Brief DNA consistently', () => {
    const reqText = 'Build an e-commerce store with login, modern design, and unlimited revisions.';
    const state = enforceAssumptionFirewall(
      reqText,
      createEmptyProjectState(reqText, 'E-commerce', 'Risky Store')
    );

    const scopeRisk = computeScopeRiskMeter(state);
    expect(scopeRisk).toBeGreaterThan(20);

    const radar = evaluateRiskRadar(state, [], 1);
    expect(radar.axes).toHaveLength(7);
    expect(radar.axes.map((a) => a.category)).toContain('Budget Risk');
    expect(radar.axes.map((a) => a.category)).toContain('Resource Availability Risk');
    expect(radar.overallRiskScore).toBeGreaterThan(35);

    const dna = computeBriefDna(state, 28, scopeRisk);
    expect(dna.dimensions).toHaveLength(6);
    expect(dna.fingerprintHash).toMatch(/^[0-9A-F]{2}(-[0-9A-F]{2}){5}$/);
    expect(dna.signatureLabel.length).toBeGreaterThan(3);

    const assumptions = scanDeterministicAssumptions(reqText, [], state.requirements, state.metadata);
    expect(assumptions.some((a) => a.statement.toLowerCase().includes('content') || a.statement.toLowerCase().includes('copy'))).toBe(true);
    expect(assumptions.some((a) => a.statement.toLowerCase().includes('authentication'))).toBe(true);

    const gaps = scanDeterministicIntentGaps(reqText, []);
    expect(gaps.some((g) => g.topic.includes('Storefront Discovery'))).toBe(true);
    expect(gaps.some((g) => g.topic.includes('Visual Design'))).toBe(true);
  });

  it('hydrates legacy ProjectState safely without losing or crashing on missing newer fields', () => {
    const legacy = {
      metadata: { title: 'Legacy Brief', category: 'Website development' as const },
      lastAnalyzedAt: '2026-01-01T00:00:00.000Z',
    } as Partial<ProjectState>;
    const hydrated = hydrateProjectState(legacy);
    expect(hydrated.metadata.title).toBe('Legacy Brief');
    expect(hydrated.analysisStatus).toBe('completed');
    expect(Array.isArray(hydrated.assumptions)).toBe(true);
    expect(Array.isArray(hydrated.definitionOfDoneSpecs)).toBe(true);
    expect(Array.isArray(hydrated.meetingNotesHistory)).toBe(true);
  });
});

describe('Resilient AI Layer & Fallback Orchestration', () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalFallbackModel = process.env.GEMINI_FALLBACK_MODEL;
  const originalExtUrl = process.env.AI_FALLBACK_BASE_URL;
  const originalExtKey = process.env.AI_FALLBACK_API_KEY;
  const originalExtModel = process.env.AI_FALLBACK_MODEL;

  beforeEach(() => {
    resetDbForTests(':memory:');
    clearAiRuntimeCachesForTests();
    process.env.GEMINI_API_KEY = 'test-valid-key-placeholder-12345';
    delete process.env.GEMINI_FALLBACK_MODEL;
    delete process.env.AI_FALLBACK_BASE_URL;
    delete process.env.AI_FALLBACK_API_KEY;
    delete process.env.AI_FALLBACK_MODEL;
  });

  afterEach(() => {
    clearAiRuntimeCachesForTests();
    if (originalGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalGeminiKey;
    if (originalFallbackModel === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
    else process.env.GEMINI_FALLBACK_MODEL = originalFallbackModel;
    if (originalExtUrl === undefined) delete process.env.AI_FALLBACK_BASE_URL;
    else process.env.AI_FALLBACK_BASE_URL = originalExtUrl;
    if (originalExtKey === undefined) delete process.env.AI_FALLBACK_API_KEY;
    else process.env.AI_FALLBACK_API_KEY = originalExtKey;
    if (originalExtModel === undefined) delete process.env.AI_FALLBACK_MODEL;
    else process.env.AI_FALLBACK_MODEL = originalExtModel;
  });

  it('retries 503 high-demand transient error and recovers on subsequent attempt', async () => {
    let calls = 0;
    const transport: AiTransport = {
      async call() {
        calls += 1;
        if (calls === 1) {
          throw new Error('503 UNAVAILABLE: The AI model is temporarily experiencing high demand.');
        }
        return { text: JSON.stringify({ ok: true }) };
      },
    };

    const res = await executeAiRequest({
      operation: 'test_503_retry',
      prompt: 'test',
      schema: z.object({ ok: z.boolean() }),
      maxRetries: 1,
      transport,
    });
    expect(calls).toBe(2);
    expect(res.data.ok).toBe(true);
    expect(res.modelUsed).toBe(PRIMARY_GEMINI_MODEL);
    expect(res.fallbackUsed).toBe(false);
  });

  it('falls back to fallback Gemini model when primary model fails repeatedly with 503/429', async () => {
    const modelsCalled: string[] = [];
    const transport: AiTransport = {
      async call(params) {
        modelsCalled.push(params.model);
        if (params.model === PRIMARY_GEMINI_MODEL) {
          throw new Error('503 UNAVAILABLE: overloaded');
        }
        return { text: JSON.stringify({ recovered: true }) };
      },
    };

    const res = await executeAiRequest({
      operation: 'test_fallback_model',
      prompt: 'test',
      schema: z.object({ recovered: z.boolean() }),
      maxRetries: 0,
      transport,
    });
    expect(modelsCalled).toEqual([PRIMARY_GEMINI_MODEL, 'gemini-3.1-flash-lite']);
    expect(res.fallbackUsed).toBe(true);
    expect(res.modelUsed).toBe('gemini-3.1-flash-lite');
    expect(res.data.recovered).toBe(true);
  });

  it('halts futile retries immediately on daily quota exhaustion and throws AI_QUOTA_EXHAUSTED', async () => {
    let calls = 0;
    const transport: AiTransport = {
      async call() {
        calls += 1;
        throw new Error(
          '429 RESOURCE_EXHAUSTED: Quota exceeded for metric generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20 PerDay'
        );
      },
    };

    await expect(
      executeAiRequest({
        operation: 'test_daily_quota',
        prompt: 'test',
        schema: z.object({ ok: z.boolean() }),
        maxRetries: 2,
        allowFallback: false,
        transport,
      })
    ).rejects.toMatchObject({
      code: 'AI_QUOTA_EXHAUSTED',
      statusCode: 429,
      isDailyQuota: true,
    });
    expect(calls).toBe(1);
  });

  it('classifies invalid API key (403), missing API key (503), timeout (504), and malformed JSON (502)', async () => {
    // Missing key
    delete process.env.GEMINI_API_KEY;
    await expect(
      executeAiRequest({
        operation: 'test_missing_key',
        prompt: 'test',
      })
    ).rejects.toMatchObject({ code: 'AI_UNAVAILABLE', statusCode: 503 });

    // Invalid key (403) stops without retrying
    process.env.GEMINI_API_KEY = 'bad-key';
    let keyCalls = 0;
    await expect(
      executeAiRequest({
        operation: 'test_invalid_key',
        prompt: 'test',
        maxRetries: 2,
        transport: {
          async call() {
            keyCalls += 1;
            throw new Error('403 PERMISSION_DENIED: API_KEY_INVALID');
          },
        },
      })
    ).rejects.toMatchObject({ code: 'AI_KEY_INVALID', statusCode: 403 });
    expect(keyCalls).toBe(1);

    // Timeout via AbortSignal
    await expect(
      executeAiRequest({
        operation: 'test_timeout',
        prompt: 'test',
        maxRetries: 0,
        allowFallback: false,
        timeoutMs: 30,
        transport: {
          async call({ signal }) {
            return await new Promise((_, reject) => {
              signal.addEventListener('abort', () => {
                const e = new Error('The operation was aborted');
                e.name = 'AbortError';
                reject(e);
              });
            });
          },
        },
      })
    ).rejects.toMatchObject({ code: 'AI_TIMEOUT', statusCode: 504 });

    // Malformed JSON
    await expect(
      executeAiRequest({
        operation: 'test_bad_json',
        prompt: 'test',
        maxRetries: 0,
        allowFallback: false,
        schema: z.object({ a: z.string() }),
        transport: {
          async call() {
            return { text: 'Not valid JSON at all {' };
          },
        },
      })
    ).rejects.toMatchObject({ code: 'AI_INVALID_JSON', statusCode: 502 });
  });

  it('deduplicates identical concurrent in-flight requests and caches identical results', async () => {
    let calls = 0;
    const transport: AiTransport = {
      async call() {
        calls += 1;
        await new Promise((r) => setTimeout(r, 25));
        return { text: JSON.stringify({ value: 42 }) };
      },
    };

    const opts = {
      operation: 'test_dedup',
      prompt: 'same prompt',
      dedupKey: 'dedup-key-1',
      cacheKey: 'cache-key-1',
      schema: z.object({ value: z.number() }),
      transport,
    };

    const [a, b] = await Promise.all([executeAiRequest(opts), executeAiRequest(opts)]);
    expect(calls).toBe(1);
    expect(a.data.value).toBe(42);
    expect(b.data.value).toBe(42);

    const c = await executeAiRequest(opts);
    expect(calls).toBe(1);
    expect(c.cached).toBe(true);
    const status = getAiStatusSummary();
    expect(status.recentUsageCount).toBeGreaterThanOrEqual(2);
  });
});

describe('End-to-End Platform API Integration (Analysis Preservation + All 20 Features)', () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    resetDbForTests(':memory:');
    clearAiRuntimeCachesForTests();
    process.env.GEMINI_API_KEY = 'test-api-key-12345';
  });

  afterEach(() => {
    clearAiRuntimeCachesForTests();
    if (originalGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalGeminiKey;
  });

  function createMockFeatureTransport(options: { failAnalyze?: boolean } = {}): AiTransport {
    return {
      async call(params) {
        const prompt = params.prompt;
        if (prompt.includes('Analyze the following client project request')) {
          if (options.failAnalyze) {
            throw new AiServiceError(
              'Gemini API quota exceeded (limit: 20 PerDay).',
              429,
              'AI_QUOTA_EXHAUSTED',
              { provider: 'gemini', model: params.model, isDailyQuota: true }
            );
          }
          return {
            text: JSON.stringify({
              metadata: {
                title: 'Boutique E-Commerce Platform',
                objective: 'Launch an online boutique store with admin inventory dashboard',
                description: 'A boutique e-commerce website with product catalog, checkout, and admin dashboard.',
                category: 'E-commerce',
                targetAudience: 'Online shoppers',
                pagesOrScreens: ['Home', 'Catalog', 'Checkout', 'Admin Dashboard'],
                platformsAndDevices: ['Desktop Web', 'Mobile Web'],
                userRoles: ['Shopper', 'Admin'],
                integrations: ['Stripe'],
                budget: '$8,000',
                deadline: '2027-04-30',
                timeline: '6 weeks',
                clientResponsibilities: ['Provide product photos'],
                freelancerResponsibilities: ['Build storefront and checkout'],
                constraints: ['PCI compliance via Stripe Checkout'],
                exclusions: ['Native mobile apps'],
                maintenanceAndSupport: 'To be confirmed',
                detectedLanguage: 'English',
                writingStyle: 'Direct',
              },
              requirements: [
                {
                  id: 'REQ-001',
                  title: 'Online storefront catalog and checkout',
                  description: 'Build an online store with product catalog and Stripe checkout.',
                  domain: 'Functional',
                  classification: 'CONFIRMED',
                  sourceQuote: 'Build an online store with product catalog and Stripe checkout.',
                  explanation: 'Explicitly stated in original client request.',
                  whyItMatters: 'Core revenue feature.',
                  suggestedQuestion: null,
                  priority: 'Critical',
                  priorityBasis: 'Core business goal',
                  completenessMissing: [],
                  testabilityNote: 'Checkout completes test transaction',
                  feasibilityNote: null,
                  atomicitySuggestion: null,
                  confidence: 95,
                },
              ],
              assumptions: [
                {
                  id: 'ASM-001',
                  category: 'Unverified Assumption',
                  statement: 'Standard shipping flat-rate calculation assumed until carrier APIs confirmed.',
                  originalText: null,
                  whyAssumption: 'Shipping methods were not detailed.',
                  potentialImpact: 'Carrier integration adds time.',
                  suggestedQuestion: 'Do you need flat-rate shipping or live carrier rate calculation?',
                },
              ],
              intentGaps: [],
              ambiguities: [],
              missingDecisions: [
                {
                  id: 'MIS-001',
                  item: 'Return & refund policy rules',
                  category: 'Scope',
                  whyItMatters: 'Affects order workflow.',
                  impact: 'Refund automation effort',
                  suggestedQuestion: 'How should customer returns and refunds be handled?',
                },
              ],
              contradictions: [],
              duplicates: [],
              dependencies: [],
              scopeRisks: [],
              questions: [
                {
                  id: 'CLQ-001',
                  question: 'Which shipping methods should be supported at launch?',
                  priority: 'Critical',
                  group: 'Technical constraints',
                  linkedRequirementId: 'REQ-001',
                  sourceReason: 'Missing shipping specification',
                },
              ],
              deliverables: [
                {
                  id: 'DLV-001',
                  name: 'E-Commerce Storefront & Checkout',
                  description: 'Product catalog and Stripe checkout flow.',
                  requirementId: 'REQ-001',
                  sourceReference: 'Build an online store with product catalog and Stripe checkout.',
                  priority: 'Critical',
                },
              ],
              acceptanceCriteria: [
                {
                  id: 'ACC-001',
                  requirementId: 'REQ-001',
                  criterion: 'Customer can add products to cart and complete Stripe test checkout.',
                  verificationMethod: 'Staging checkout test',
                  unresolvedDetails: [],
                  assumptionsNeedingApproval: [],
                },
              ],
              userStories: [
                {
                  id: 'UST-001',
                  role: 'Shopper',
                  goal: 'complete checkout securely',
                  benefit: 'purchase boutique items online',
                  linkedRequirementId: 'REQ-001',
                  acceptanceCriteria: ['Stripe test card succeeds'],
                },
              ],
              devilAdvocate: [],
              terminology: [],
            }),
          };
        }

        if (prompt.includes('BriefReady AI Project Copilot')) {
          return {
            text: JSON.stringify({
              answer: 'Development should wait until shipping rules (CLQ-001) and refund handling are clarified.',
              suggestedFollowUps: ['Ask client about shipping rates', 'Review Readiness blockers'],
            }),
          };
        }

        if (prompt.includes('What-If')) {
          return {
            text: JSON.stringify({
              scenarioName: 'Add multi-currency support',
              deliverableDifferences: ['Currency switcher in header'],
              additionalFunctionality: ['FX rate sync and currency formatting'],
              dependencies: ['Stripe multi-currency account settings'],
              newQuestions: ['Which currencies must be supported at launch?'],
              scopeImplications: ['Expands pricing display and checkout QA'],
              potentialRisks: ['Rounding mismatch on refunds'],
              estimatedImpact: {
                scope: '+20% hypothetical expansion',
                workload: '+3-5 days estimated design/dev effort',
                timeline: 'Shifts launch buffer if currency QA added',
                dependencies: 'Stripe multi-currency activation',
                risk: 'Medium FX edge-case risk',
                readinessScoreDelta: -6,
              },
            }),
          };
        }

        if (prompt.includes('PREVIOUS ORIGINAL REQUEST')) {
          return {
            text: JSON.stringify({
              summary: 'Updated request adds multi-vendor marketplace support, heavily increasing complexity.',
              addedRequirements: ['Vendor onboarding & payout splits'],
              removedRequirements: [],
              modifiedRequirements: ['Catalog now requires vendor attribution'],
              changedDeliverables: ['Vendor Portal module'],
              changedDependencies: ['Stripe Connect onboarding'],
              newRisks: ['Marketplace compliance and payout tax handling'],
              affectedAcceptanceCriteria: ['ACC-001 needs vendor split verification'],
              readinessDeltaEstimate: -15,
              riskDeltaEstimate: 25,
            }),
          };
        }

        if (prompt.includes('Roleplay realistically as the CLIENT')) {
          return {
            text: JSON.stringify({
              clientReply: 'We only ship domestically using a flat $10 fee for now.',
              hiddenConcernRevealed: 'Client wants simple flat-rate shipping initially.',
            }),
          };
        }

        if (prompt.includes('Meeting Preparation Report')) {
          return {
            text: JSON.stringify({
              communicationClarityScore: 88,
              strengths: ['Asked concrete shipping constraint question'],
              unansweredQuestions: ['Confirm refund window days'],
              missingDecisionsFlagged: ['Tax calculation setup'],
              recommendedNextQuestions: ['Should tax be calculated automatically via Stripe Tax?'],
              meetingPrepSummary: 'Strong discovery progress; confirm tax and return rules next.',
            }),
          };
        }

        if (prompt.includes('Run 3 independent specialist analyses')) {
          const isPass1 = prompt.includes('Requirement Analyst');
          return {
            text: JSON.stringify({
              agents: isPass1
                ? [
                    { agentRole: 'Requirement Analyst', summary: 'Core checkout req grounded.', keyFindings: ['REQ-001 verified'], recommendations: ['Split admin reqs'], confidence: 90 },
                    { agentRole: 'Scope Analyst', summary: 'Exclusions present.', keyFindings: ['Mobile excluded'], recommendations: ['Add revision cap'], confidence: 86 },
                    { agentRole: 'Risk Analyst', summary: 'Shipping unclear.', keyFindings: ['CLQ-001 open'], recommendations: ['Lock shipping rule'], confidence: 84 },
                  ]
                : [
                    { agentRole: 'Technical Analyst', summary: 'Stripe integration clear.', keyFindings: ['PCI via Checkout'], recommendations: ['Verify webhook secret'], confidence: 89 },
                    { agentRole: 'Client Communication Agent', summary: 'One critical question.', keyFindings: ['Ask shipping'], recommendations: ['Send concise email'], confidence: 91 },
                    { agentRole: 'Quality Reviewer', summary: 'Ready for draft sign-off.', keyFindings: ['1 criterion drafted'], recommendations: ['Get client DoD approval'], confidence: 87 },
                  ],
            }),
          };
        }

        if (prompt.includes('Final Coordinator Agent')) {
          return {
            text: JSON.stringify({
              coordinatorSummary: 'Project scope is well grounded; resolve shipping rules and obtain client approval before kickoff.',
              mergedPriorities: ['Resolve shipping method (CLQ-001)', 'Verify Stripe webhook ownership', 'Approve DoD criteria'],
              conflictsResolved: ['Aligned Scope and Technical teams on Stripe Checkout PCI scope'],
            }),
          };
        }

        if (prompt.includes('Definition of Done')) {
          return {
            text: JSON.stringify({
              functionality: ['Cart updates quantity and subtotal accurately'],
              usability: ['Clear inline validation errors at checkout'],
              responsiveness: ['Mobile & desktop viewports tested down to 360px'],
              security: ['Stripe webhooks verified via signature header'],
              performance: ['Checkout page interactive within target SLA (Requires client confirmation)'],
              testing: ['Automated Stripe test card payment passes end-to-end'],
            }),
          };
        }

        if (prompt.includes('MEETING NOTES / TRANSCRIPT')) {
          return {
            text: JSON.stringify({
              newRequirements: ['Add promo code input field at checkout'],
              clientDecisions: ['Approved $10 flat-rate domestic shipping'],
              pendingQuestions: ['Should promo codes support percentage and fixed discounts?'],
              scopeChanges: ['Promo code engine added post-initial brief'],
              actionItems: ['Send updated v3 brief for signature'],
              deadlines: ['Launch target confirmed April 30, 2027'],
              dependencies: ['Client to provide discount code list'],
            }),
          };
        }

        if (prompt.includes('Project Timeline Roadmap')) {
          return {
            text: JSON.stringify({
              disclaimer: 'Editable timeline grounded in project deadline 2027-04-30.',
              phases: [
                {
                  id: 'PHS-1',
                  name: 'Discovery & Clarification Sign-Off',
                  suggestedDuration: 'Week 1',
                  isUnconfirmedEstimate: false,
                  tasks: ['Confirm shipping & refund policies'],
                  milestones: ['Brief v2 approved'],
                  dependencies: ['Client responses'],
                  approvalCheckpoint: 'Written Brief Approval',
                },
              ],
            }),
          };
        }

        if (prompt.includes('Client Proposal')) {
          return {
            text: JSON.stringify({
              understanding: 'Build a boutique e-commerce website with Stripe checkout.',
              proposedScope: 'Product catalog, cart, and Stripe Checkout integration.',
              deliverables: ['E-Commerce Storefront & Checkout'],
              suggestedMilestones: ['M1: Brief Approval', 'M2: Staging Checkout', 'M3: Launch'],
              clientResponsibilities: ['Provide product photos'],
              exclusions: ['Native mobile apps'],
              assumptions: ['Flat-rate shipping until confirmed'],
              pendingDecisions: ['Return & refund policy rules'],
              approvalRequirements: 'Client sign-off required prior to kickoff.',
            }),
          };
        }

        return { text: JSON.stringify({}) };
      },
    };
  }

  it('exercises full lifecycle across AI analysis, quota-failure state preservation, intelligence endpoints, and SQLite persistence', async () => {
    setAiTransportForTests(createMockFeatureTransport());
    const { server, baseUrl } = await startTestServer();
    try {
      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'pro@briefready.test', name: 'Alex Pro', password: 'Password123!' }),
      });
      const { token } = (await regRes.json()) as { token: string };
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

      // Check AI status endpoint
      const statusRes = await fetch(`${baseUrl}/api/ai/status`, { headers });
      expect(statusRes.status).toBe(200);
      const statusJson = (await statusRes.json()) as { aiStatus: { primaryModel: string; fallbackGeminiModel: string } };
      expect(statusJson.aiStatus.primaryModel).toBe(PRIMARY_GEMINI_MODEL);
      expect(statusJson.aiStatus.fallbackGeminiModel).toBe('gemini-3.1-flash-lite');

      // Create project
      const createRes = await fetch(`${baseUrl}/api/projects`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: 'Boutique Store',
          category: 'E-commerce',
          original_request:
            'Build an online store with product catalog and Stripe checkout. Budget is $8,000 and target deadline is 2027-04-30. Client will provide product photos.',
        }),
      });
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as { project: FullProject };
      const projectId = created.project.id;
      expect(created.project.metrics?.analysisStatus).toBe('idle');

      // Run AI Analysis
      const analyzeRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/analyze`, {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      expect(analyzeRes.status).toBe(200);
      const analyzed = (await analyzeRes.json()) as { project: FullProject };
      expect(analyzed.project.metrics?.confirmedCount).toBe(1);
      expect(analyzed.project.metrics?.analysisStatus).toBe('completed');
      expect(analyzed.project.readiness.score?.score).toBeGreaterThan(30);

      // Re-run analysis when quota is exhausted -> must return 429 AND preserve existing confirmed requirements!
      clearAiRuntimeCachesForTests();
      setAiTransportForTests(createMockFeatureTransport({ failAnalyze: true }));
      const failedAnalyzeRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/analyze`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ bypassCache: true }),
      });
      expect(failedAnalyzeRes.status).toBe(429);
      const errBody = (await failedAnalyzeRes.json()) as { code: string; error: string };
      expect(errBody.code).toBe('AI_QUOTA_EXHAUSTED');

      const reloadedRes = await fetch(`${baseUrl}/api/projects/${projectId}`, { headers });
      const reloaded = (await reloadedRes.json()) as { project: FullProject };
      expect(reloaded.project.state.requirements).toHaveLength(1);
      expect(reloaded.project.state.analysisStatus).toBe('unavailable');
      expect(reloaded.project.state.lastAnalysisError).toContain('quota exceeded');

      // Restore working mock transport for remaining feature routes
      setAiTransportForTests(createMockFeatureTransport());

      // Copilot (POST + GET persistence)
      const copilotPost = await fetch(`${baseUrl}/api/projects/${projectId}/ai/copilot`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ question: 'Is this project ready to start development?' }),
      });
      expect(copilotPost.status).toBe(200);
      const copilotGet = await fetch(`${baseUrl}/api/projects/${projectId}/ai/copilot`, { headers });
      const copilotMessages = (await copilotGet.json()) as { messages: Array<{ role: string; content: string }> };
      expect(copilotMessages.messages).toHaveLength(2);
      expect(copilotMessages.messages[1]?.content).toContain('shipping rules');

      // What-If Simulation
      const whatIfRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/what-if`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ scenario: 'What if the client adds multi-currency support?' }),
      });
      expect(whatIfRes.status).toBe(200);
      const whatIfJson = (await whatIfRes.json()) as { scenario: { estimatedImpact?: { readinessScoreDelta: number } } };
      expect(whatIfJson.scenario.estimatedImpact?.readinessScoreDelta).toBe(-6);

      // Change Impact Analyzer
      const impactRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/change-impact`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          updatedRequestText:
            'Build an online store with product catalog, Stripe checkout, AND a multi-vendor marketplace.',
        }),
      });
      expect(impactRes.status).toBe(200);
      const impactJson = (await impactRes.json()) as { report: { addedRequirements: string[]; readinessDeltaEstimate: number } };
      expect(impactJson.report.addedRequirements).toContain('Vendor onboarding & payout splits');

      // Client Conversation Simulator + Report
      const simTurnRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/client-sim`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ focusTopic: 'Shipping Rules', message: 'Do you need live carrier rates or flat-rate shipping?' }),
      });
      expect(simTurnRes.status).toBe(200);
      const simReportRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/client-sim/report`, {
        method: 'POST',
        headers,
      });
      expect(simReportRes.status).toBe(200);
      const simReportJson = (await simReportRes.json()) as { report: { communicationClarityScore: number } };
      expect(simReportJson.report.communicationClarityScore).toBe(88);

      // Multi-Agent Project Review
      const multiAgentRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/multi-agent`, {
        method: 'POST',
        headers,
      });
      expect(multiAgentRes.status).toBe(200);
      const multiAgentJson = (await multiAgentRes.json()) as { review: { agentOutputs: unknown[]; coordinatorSummary: string } };
      expect(multiAgentJson.review.agentOutputs).toHaveLength(6);
      expect(multiAgentJson.review.coordinatorSummary).toContain('shipping rules');

      // Definition of Done Generator
      const dodRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/definition-of-done`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ requirementId: 'REQ-001' }),
      });
      expect(dodRes.status).toBe(200);
      const dodJson = (await dodRes.json()) as { dod: { security: string[]; approved: boolean } };
      expect(dodJson.dod.security.length).toBeGreaterThan(0);
      expect(dodJson.dod.approved).toBe(false);

      // Meeting-to-Brief Converter (extract -> pending review -> apply -> brief version incremented)
      const mtgRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/meeting-notes`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ rawNotes: 'Client confirmed $10 flat-rate domestic shipping and asked for promo codes.' }),
      });
      expect(mtgRes.status).toBe(200);
      const mtgJson = (await mtgRes.json()) as { extraction: { id: string; status: string } };
      expect(mtgJson.extraction.status).toBe('pending_review');

      const applyMtgRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/apply-meeting-notes`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ extractionId: mtgJson.extraction.id, action: 'apply' }),
      });
      expect(applyMtgRes.status).toBe(200);
      const afterMtg = (await applyMtgRes.json()) as { project: FullProject };
      expect(afterMtg.project.state.requirements.length).toBe(2);

      // Proposal Generator + Editable Save
      const propRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/proposal`, {
        method: 'POST',
        headers,
      });
      expect(propRes.status).toBe(200);
      const propJson = (await propRes.json()) as { proposal: { id: string; understanding: string } };
      const propPatch = await fetch(`${baseUrl}/api/projects/${projectId}/proposal`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ proposal: { ...propJson.proposal, understanding: 'Edited client proposal text.' } }),
      });
      expect(propPatch.status).toBe(200);

      // Timeline Builder + Editable Save
      const tmlRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/timeline`, {
        method: 'POST',
        headers,
      });
      expect(tmlRes.status).toBe(200);
      const tmlJson = (await tmlRes.json()) as { timeline: { phases: Array<{ name: string }> } };
      expect(tmlJson.timeline.phases).toHaveLength(1);
      const tmlPatch = await fetch(`${baseUrl}/api/projects/${projectId}/timeline`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ timeline: { ...tmlJson.timeline, disclaimer: 'Updated roadmap note' } }),
      });
      expect(tmlPatch.status).toBe(200);

      // One-Click Developer Handoff Package
      const handoffRes = await fetch(`${baseUrl}/api/projects/${projectId}/ai/handoff`, {
        method: 'POST',
        headers,
      });
      expect(handoffRes.status).toBe(200);
      const handoffJson = (await handoffRes.json()) as { handoff: { confirmedRequirements: unknown[]; briefDnaSummary: string } };
      expect(handoffJson.handoff.confirmedRequirements.length).toBeGreaterThanOrEqual(2);

      // Extended status update & Dashboard intelligenceSummary
      const statusPatch = await fetch(`${baseUrl}/api/projects/${projectId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: 'Ready to Start' }),
      });
      expect(statusPatch.status).toBe(200);

      const listRes = await fetch(`${baseUrl}/api/projects`, { headers });
      expect(listRes.status).toBe(200);
      const listJson = (await listRes.json()) as {
        intelligenceSummary: { totalProjects: number; averageReadinessScore: number; readyToStartCount: number };
      };
      expect(listJson.intelligenceSummary.totalProjects).toBe(1);
      expect(listJson.intelligenceSummary.averageReadinessScore).toBeGreaterThan(0);
      expect(listJson.intelligenceSummary.readyToStartCount).toBe(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});


