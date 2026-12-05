import { beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import http from 'node:http';
import { resetDbForTests } from '../server/db.ts';
import { enforceAssumptionFirewall } from '../server/assumptionFirewall.ts';
import {
  buildAuditReport,
  buildDefaultBriefSections,
  createEmptyProjectState,
  evaluateProjectReadiness,
  runDeterministicQualityAudit,
} from '../server/readiness.ts';
import { createApiApp } from '../server/routes.ts';
import type { ApprovalRecord, ProjectState } from '../src/types/briefready.ts';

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
  beforeEach(() => {
    resetDbForTests(':memory:');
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

