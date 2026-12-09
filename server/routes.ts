import crypto from 'node:crypto';
import express, { type Express, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  clearSessionCookie,
  createSession,
  hashPassword,
  hashToken,
  rateLimit,
  requireAuth,
  setSessionCookie,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import {
  AiServiceError,
  analyzeClientRequest,
  analyzeExpectationAndDisagreements,
  analyzeRequestChangeImpact,
  analyzeScopeChange,
  buildDeveloperHandoffPackage,
  evaluateClientConversation,
  extractMeetingNotesToBrief,
  generateClientCommunication,
  generateDefinitionOfDone,
  generateEditableProposal,
  generateProjectDocument,
  generateTimelineRoadmap,
  mapClientClarificationResponse,
  runAiBriefAudit,
  runClientConversationTurn,
  runMultiAgentProjectReview,
  runProjectCopilotChat,
  runWhatIfSimulation,
  translateBriefSections,
} from './aiEngine.ts';
import { getAiStatusSummary } from './aiProvider.ts';
import { enforceAssumptionFirewall } from './assumptionFirewall.ts';
import { getDb, newId } from './db.ts';
import {
  buildAuditReport,
  buildDefaultBriefSections,
  computeBriefDna,
  computeScopeDrift,
  computeScopeRiskMeter,
  createEmptyProjectState,
  evaluateProjectReadiness,
  evaluateRiskRadar,
  hydrateProjectState,
  runDeterministicQualityAudit,
} from './readiness.ts';
import {
  PROJECT_CATEGORIES,
  type ApprovalRecord,
  type BriefVersionRecord,
  type ClientProposalDraft,
  type CopilotMessage,
  type DecisionLedgerEntry,
  type FullProject,
  type ProjectActivityEntry,
  type ProjectCategory,
  type ProjectState,
  type ProjectStatus,
  type ProjectSummary,
  type ProjectTimelinePlan,
  type ReadinessAssessment,
  type ReadinessScoreCategory,
  type ReadinessScoreSnapshot,
} from '../src/types/briefready.ts';

function getOwnedProjectRow(projectId: string, userId: string) {
  const db = getDb();
  return db
    .prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?')
    .get(projectId, userId) as
    | {
        id: string;
        user_id: string;
        title: string;
        category: ProjectCategory;
        status: ProjectStatus;
        is_archived: number;
        language: string;
        original_request: string;
        freelancer_interpretation: string;
        notes: string;
        state_json: string;
        current_version: number;
        frozen_at: string | null;
        frozen_state_json: string | null;
        created_at: string;
        updated_at: string;
      }
    | undefined;
}

function recordReadinessSnapshot(
  projectId: string,
  versionNumber: number,
  readiness: ReadinessAssessment
): void {
  if (!readiness.score) return;
  const db = getDb();
  const latest = db
    .prepare('SELECT score, version_number, summary FROM readiness_history WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(projectId) as { score: number; version_number: number; summary: string } | undefined;

  if (
    latest &&
    latest.score === readiness.score.score &&
    latest.version_number === versionNumber &&
    latest.summary === readiness.score.summary
  ) {
    return;
  }

  db.prepare(
    'INSERT INTO readiness_history (id, project_id, version_number, score, band, summary, breakdown_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    newId('rdh'),
    projectId,
    versionNumber,
    readiness.score.score,
    readiness.score.band,
    readiness.score.summary,
    JSON.stringify(readiness.score.categories),
    new Date().toISOString()
  );
}

function hydrateFullProject(row: NonNullable<ReturnType<typeof getOwnedProjectRow>>): FullProject {
  const db = getDb();
  const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
  const versions = db
    .prepare('SELECT * FROM brief_versions WHERE project_id = ? ORDER BY version_number DESC')
    .all(row.id) as BriefVersionRecord[];
  const approvals = db
    .prepare('SELECT * FROM approval_records WHERE project_id = ? ORDER BY created_at DESC')
    .all(row.id) as ApprovalRecord[];
  const decisions = db
    .prepare('SELECT * FROM decision_ledger WHERE project_id = ? ORDER BY created_at DESC')
    .all(row.id) as DecisionLedgerEntry[];
  const activity = db
    .prepare('SELECT * FROM project_activity WHERE project_id = ? ORDER BY created_at DESC LIMIT 100')
    .all(row.id) as ProjectActivityEntry[];

  const readinessHistoryRows = db
    .prepare('SELECT * FROM readiness_history WHERE project_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(row.id) as Array<{
      id: string;
      project_id: string;
      version_number: number;
      score: number;
      band: string;
      summary: string;
      breakdown_json: string;
      created_at: string;
    }>;

  const readinessHistory: ReadinessScoreSnapshot[] = readinessHistoryRows.map((r) => ({
    id: r.id,
    project_id: r.project_id,
    version_number: r.version_number,
    score: r.score,
    band: r.band as ReadinessScoreSnapshot['band'],
    summary: r.summary,
    breakdown: JSON.parse(r.breakdown_json) as ReadinessScoreCategory[],
    created_at: r.created_at,
  }));

  const copilotRows = db
    .prepare('SELECT * FROM ai_conversations WHERE project_id = ? ORDER BY created_at ASC LIMIT 100')
    .all(row.id) as Array<{
      id: string;
      project_id: string;
      role: 'user' | 'assistant';
      content: string;
      suggested_actions_json: string;
      created_at: string;
    }>;

  const copilotMessages: CopilotMessage[] = copilotRows.map((c) => ({
    id: c.id,
    project_id: c.project_id,
    role: c.role,
    content: c.content,
    suggestedActions: JSON.parse(c.suggested_actions_json || '[]') as string[],
    created_at: c.created_at,
  }));

  const readiness = evaluateProjectReadiness(state, approvals, row.current_version);
  const scopeRiskMeter = computeScopeRiskMeter(state);
  const riskRadar = evaluateRiskRadar(state, approvals, row.current_version);
  const briefDna = computeBriefDna(state, readiness.score?.score ?? 0, scopeRiskMeter);

  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    category: row.category,
    status: row.status,
    is_archived: row.is_archived,
    language: row.language,
    original_request: row.original_request,
    freelancer_interpretation: row.freelancer_interpretation,
    notes: row.notes,
    current_version: row.current_version,
    frozen_at: row.frozen_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    state,
    readiness,
    riskRadar,
    scopeRiskMeter,
    briefDna,
    readinessHistory,
    copilotMessages,
    versions,
    approvals,
    decisions,
    activity,
    metrics: {
      confirmedCount: state.requirements.filter((r) => r.classification === 'CONFIRMED').length,
      unclearCount: state.requirements.filter((r) => r.classification === 'UNCLEAR').length,
      missingCount: state.requirements.filter((r) => r.classification === 'MISSING').length,
      unansweredCriticalQuestions: state.questions.filter((q) => !q.answered && q.priority === 'Critical').length,
      openRisksCount: state.scopeRisks.filter((r) => !r.resolved).length,
      contradictionsCount: state.contradictions.filter((c) => !c.resolved).length,
      assumptionsCount: (state.assumptions ?? []).filter((a) => a.status === 'unverified').length,
      pendingClientDecisions:
        state.questions.filter((q) => !q.answered).length +
        state.missingDecisions.filter((m) => !m.resolved).length,
      analysisStatus: state.analysisStatus ?? (state.lastAnalyzedAt ? 'completed' : 'idle'),
    },
  };
}

function addActivityAndLedger(
  projectId: string,
  action: string,
  detail: string,
  ledger?: {
    eventType: DecisionLedgerEntry['event_type'];
    title: string;
    detail: string;
    sourceRef?: string;
  }
) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO project_activity (id, project_id, action, detail, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(newId('act'), projectId, action, detail, now);

  if (ledger) {
    db.prepare(
      'INSERT INTO decision_ledger (id, project_id, event_type, title, detail, source_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(newId('dec'), projectId, ledger.eventType, ledger.title, ledger.detail, ledger.sourceRef ?? '', now);
  }
}

function getApprovedClientResponses(state: ProjectState): string[] {
  return [
    ...state.questions.filter((q) => q.answered && q.clientResponse).map((q) => q.clientResponse!),
    ...state.clientResponseProposals
      .filter((p) => p.status === 'applied')
      .flatMap((p) => [p.rawResponse, ...p.proposedUpdates.map((u) => u.sourceQuote).filter(Boolean)]),
  ];
}

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const aiStatus = getAiStatusSummary();
    res.json({
      status: 'ok',
      aiConfigured: aiStatus.primaryConfigured || aiStatus.externalFallbackConfigured,
      aiStatus,
    });
  });

  app.get('/api/ai/status', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ aiStatus: getAiStatusSummary() });
  });

  // ---------------------------------------------------------------------------
  // AUTHENTICATION ROUTES
  // ---------------------------------------------------------------------------
  const registerSchema = z.object({
    email: z.string().email().max(200),
    name: z.string().min(1).max(120),
    password: z.string().min(8).max(128),
    role: z.string().max(80).optional(),
    company: z.string().max(120).optional(),
  });

  app.post('/api/auth/register', rateLimit(20, 60_000), (req: Request, res: Response) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration data.' });
      return;
    }

    const db = getDb();
    const email = parsed.data.email.trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = newId('usr');
    const now = new Date().toISOString();
    const passwordHash = hashPassword(parsed.data.password);
    const recoveryCode = `BR-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const recoveryCodeHash = hashPassword(recoveryCode);
    const verificationCode = String(crypto.randomInt(100000, 999999));

    db.prepare(
      `INSERT INTO users (id, email, name, role, company, password_hash, recovery_code_hash, email_verified, verification_code, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    ).run(
      userId,
      email,
      parsed.data.name.trim(),
      parsed.data.role?.trim() || 'Freelancer',
      parsed.data.company?.trim() || '',
      passwordHash,
      recoveryCodeHash,
      verificationCode,
      now,
      now
    );

    const { token, expiresAt } = createSession(userId);
    setSessionCookie(req, res, token, expiresAt);

    res.status(201).json({
      user: {
        id: userId,
        email,
        name: parsed.data.name.trim(),
        role: parsed.data.role?.trim() || 'Freelancer',
        company: parsed.data.company?.trim() || '',
        email_verified: 0,
        has_recovery_code: true,
        created_at: now,
      },
      token,
      recoveryCode,
    });
  });

  const loginSchema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });

  app.post('/api/auth/login', rateLimit(30, 60_000), (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const db = getDb();
    const email = parsed.data.email.trim().toLowerCase();
    const userRow = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email) as
      | {
          id: string;
          email: string;
          name: string;
          role: string;
          company: string;
          password_hash: string;
          recovery_code_hash: string | null;
          email_verified: number;
          created_at: string;
        }
      | undefined;

    if (!userRow || !verifyPassword(parsed.data.password, userRow.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const { token, expiresAt } = createSession(userRow.id);
    setSessionCookie(req, res, token, expiresAt);

    res.json({
      user: {
        id: userRow.id,
        email: userRow.email,
        name: userRow.name,
        role: userRow.role,
        company: userRow.company,
        email_verified: userRow.email_verified,
        has_recovery_code: Boolean(userRow.recovery_code_hash),
        created_at: userRow.created_at,
      },
      token,
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    if (req.sessionId) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionId);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  const updateProfileSchema = z.object({
    name: z.string().min(1).max(120),
    role: z.string().min(1).max(80),
    company: z.string().max(120),
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile details.' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare('UPDATE users SET name = ?, role = ?, company = ?, updated_at = ? WHERE id = ?').run(
      parsed.data.name.trim(),
      parsed.data.role.trim(),
      parsed.data.company.trim(),
      now,
      req.user!.id
    );
    res.json({
      user: {
        ...req.user!,
        name: parsed.data.name.trim(),
        role: parsed.data.role.trim(),
        company: parsed.data.company.trim(),
      },
    });
  });

  app.post('/api/auth/request-verification', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const code = String(crypto.randomInt(100000, 999999));
    db.prepare('UPDATE users SET verification_code = ?, updated_at = ? WHERE id = ?').run(
      code,
      new Date().toISOString(),
      req.user!.id
    );
    // For authenticated self-verification when external SMTP is not configured, provide preview code safely to the logged-in account owner
    res.json({
      message: 'Verification code generated for your account.',
      verificationCodePreview: code,
    });
  });

  app.post('/api/auth/verify-email', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({ code: z.string().min(4).max(12) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter the verification code.' });
      return;
    }
    const db = getDb();
    const row = db
      .prepare('SELECT verification_code FROM users WHERE id = ?')
      .get(req.user!.id) as { verification_code: string | null } | undefined;

    if (!row?.verification_code || row.verification_code !== parsed.data.code.trim()) {
      res.status(400).json({ error: 'Invalid verification code.' });
      return;
    }
    db.prepare('UPDATE users SET email_verified = 1, verification_code = NULL, updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      req.user!.id
    );
    res.json({ email_verified: 1 });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    const db = getDb();
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as
      | { password_hash: string }
      | undefined;
    if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    const newHash = hashPassword(parsed.data.newPassword);
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      newHash,
      new Date().toISOString(),
      req.user!.id
    );
    res.json({ ok: true });
  });

  app.post('/api/auth/regenerate-recovery-code', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const recoveryCode = `BR-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    db.prepare('UPDATE users SET recovery_code_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(recoveryCode),
      new Date().toISOString(),
      req.user!.id
    );
    res.json({ recoveryCode });
  });

  app.post('/api/auth/forgot-password', rateLimit(15, 60_000), (req: Request, res: Response) => {
    const schema = z.object({ email: z.string().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    const db = getDb();
    const email = parsed.data.email.trim().toLowerCase();
    const userRow = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
    if (userRow) {
      const token = crypto.randomBytes(16).toString('hex');
      const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      db.prepare('UPDATE users SET reset_token_hash = ?, reset_expires_at = ? WHERE id = ?').run(
        hashToken(token),
        expires,
        userRow.id
      );
      if (process.env.NODE_ENV !== 'test') {
        console.info(`[BriefReady Password Reset] Reset token generated for ${email}: ${token}`);
      }
    }
    res.json({
      message:
        'If an account exists for that email, a password reset instruction has been generated. You can also reset using your account Recovery Code.',
    });
  });

  app.post('/api/auth/reset-password', rateLimit(15, 60_000), (req: Request, res: Response) => {
    const schema = z.object({
      email: z.string().email(),
      tokenOrRecoveryCode: z.string().min(4),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email, reset/recovery code, and 8+ character password are required.' });
      return;
    }
    const db = getDb();
    const email = parsed.data.email.trim().toLowerCase();
    const userRow = db
      .prepare('SELECT id, reset_token_hash, reset_expires_at, recovery_code_hash FROM users WHERE email = ?')
      .get(email) as
      | {
          id: string;
          reset_token_hash: string | null;
          reset_expires_at: string | null;
          recovery_code_hash: string | null;
        }
      | undefined;

    if (!userRow) {
      res.status(400).json({ error: 'Invalid reset credentials.' });
      return;
    }

    const code = parsed.data.tokenOrRecoveryCode.trim();
    const matchesResetToken =
      Boolean(userRow.reset_token_hash && userRow.reset_expires_at) &&
      new Date(userRow.reset_expires_at!).getTime() > Date.now() &&
      hashToken(code) === userRow.reset_token_hash;
    const matchesRecovery =
      Boolean(userRow.recovery_code_hash) && verifyPassword(code, userRow.recovery_code_hash!);

    if (!matchesResetToken && !matchesRecovery) {
      res.status(400).json({ error: 'Invalid or expired reset token / recovery code.' });
      return;
    }

    const tx = db.transaction(() => {
      db.prepare(
        'UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, updated_at = ? WHERE id = ?'
      ).run(hashPassword(parsed.data.newPassword), new Date().toISOString(), userRow.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userRow.id);
    });
    tx();
    res.json({ ok: true });
  });

  app.delete('/api/auth/account', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({ password: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Password confirmation is required to delete your account.' });
      return;
    }
    const db = getDb();
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as
      | { password_hash: string }
      | undefined;
    if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
      res.status(401).json({ error: 'Incorrect password.' });
      return;
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(req.user!.id);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // TEMPLATES ROUTES
  // ---------------------------------------------------------------------------
  app.get('/api/templates', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM templates WHERE is_system = 1 OR user_id = ? ORDER BY is_system DESC, created_at DESC')
      .all(req.user!.id) as Array<{
      id: string;
      user_id: string | null;
      name: string;
      category: ProjectCategory;
      description: string;
      sample_request: string;
      checklist_json: string;
      is_system: number;
      created_at: string;
    }>;

    res.json({
      templates: rows.map((r) => ({
        id: r.id,
        user_id: r.user_id,
        name: r.name,
        category: r.category,
        description: r.description,
        sample_request: r.sample_request,
        checklist_items: JSON.parse(r.checklist_json) as string[],
        is_system: r.is_system,
        created_at: r.created_at,
      })),
    });
  });

  app.post('/api/templates', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({
      name: z.string().min(2).max(120),
      category: z.enum(PROJECT_CATEGORIES),
      description: z.string().max(400),
      sample_request: z.string().min(5).max(10000),
      checklist_items: z.array(z.string()).max(30),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid template fields.' });
      return;
    }
    const db = getDb();
    const id = newId('tpl');
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO templates (id, user_id, name, category, description, sample_request, checklist_json, is_system, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)'
    ).run(
      id,
      req.user!.id,
      parsed.data.name.trim(),
      parsed.data.category,
      parsed.data.description.trim(),
      parsed.data.sample_request.trim(),
      JSON.stringify(parsed.data.checklist_items),
      now
    );
    res.status(201).json({ id });
  });

  app.delete('/api/templates/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const info = db.prepare('DELETE FROM templates WHERE id = ? AND user_id = ? AND is_system = 0').run(
      req.params.id,
      req.user!.id
    );
    if (info.changes === 0) {
      res.status(404).json({ error: 'Custom template not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // PROJECT CRUD & VERSIONING ROUTES
  // ---------------------------------------------------------------------------
  app.get('/api/projects', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC')
      .all(req.user!.id) as Array<NonNullable<ReturnType<typeof getOwnedProjectRow>>>;

    const summaries: ProjectSummary[] = rows.map((row) => {
      const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
      const approvals = db
        .prepare('SELECT * FROM approval_records WHERE project_id = ?')
        .all(row.id) as ApprovalRecord[];
      const readiness = evaluateProjectReadiness(state, approvals, row.current_version);
      const scopeRiskMeter = computeScopeRiskMeter(state);
      const riskRadar = evaluateRiskRadar(state, approvals, row.current_version);
      const briefDna = computeBriefDna(state, readiness.score?.score ?? 0, scopeRiskMeter);

      return {
        id: row.id,
        user_id: row.user_id,
        title: row.title,
        category: row.category,
        status: row.status,
        is_archived: row.is_archived,
        language: row.language,
        original_request: row.original_request,
        freelancer_interpretation: row.freelancer_interpretation,
        notes: row.notes,
        current_version: row.current_version,
        frozen_at: row.frozen_at,
        created_at: row.created_at,
        updated_at: row.updated_at,
        readiness,
        riskRadar,
        scopeRiskMeter,
        briefDna,
        metrics: {
          confirmedCount: state.requirements.filter((r) => r.classification === 'CONFIRMED').length,
          unclearCount: state.requirements.filter((r) => r.classification === 'UNCLEAR').length,
          missingCount: state.requirements.filter((r) => r.classification === 'MISSING').length,
          unansweredCriticalQuestions: state.questions.filter((q) => !q.answered && q.priority === 'Critical').length,
          openRisksCount: state.scopeRisks.filter((r) => !r.resolved).length,
          contradictionsCount: state.contradictions.filter((c) => !c.resolved).length,
          assumptionsCount: (state.assumptions ?? []).filter((a) => a.status === 'unverified').length,
          pendingClientDecisions:
            state.questions.filter((q) => !q.answered).length +
            state.missingDecisions.filter((m) => !m.resolved).length,
          analysisStatus: state.analysisStatus ?? (state.lastAnalyzedAt ? 'completed' : 'idle'),
        },
      };
    });

    const active = summaries.filter((s) => !s.is_archived);
    const totalScore = active.reduce((sum, s) => sum + (s.readiness?.score?.score ?? 0), 0);
    const averageReadinessScore = active.length > 0 ? Math.round(totalScore / active.length) : 0;
    const statusDistribution: Record<string, number> = {};
    for (const s of active) {
      statusDistribution[s.status] = (statusDistribution[s.status] ?? 0) + 1;
    }

    const recentActivity = db
      .prepare(
        `SELECT a.id, a.project_id, p.title as project_title, a.action, a.detail, a.created_at
         FROM project_activity a
         JOIN projects p ON p.id = a.project_id
         WHERE p.user_id = ?
         ORDER BY a.created_at DESC
         LIMIT 15`
      )
      .all(req.user!.id);

    res.json({
      projects: summaries,
      recentActivity,
      intelligenceSummary: {
        totalProjects: active.length,
        averageReadinessScore,
        readyToStartCount: active.filter(
          (p) => (p.readiness?.score?.score ?? 0) >= 86 || p.status === 'Ready to Start' || p.status === 'Approved'
        ).length,
        needsClarificationCount: active.filter(
          (p) =>
            p.status === 'Awaiting Clarification' ||
            p.status === 'Needs Clarification' ||
            (p.metrics?.unansweredCriticalQuestions ?? 0) > 0
        ).length,
        highRiskCount: active.filter((p) => (p.riskRadar?.overallRiskScore ?? 0) >= 60).length,
        pendingClientDecisions: active.reduce((sum, p) => sum + (p.metrics?.pendingClientDecisions ?? 0), 0),
        statusDistribution,
      },
    });
  });

  app.post('/api/projects', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({
      title: z.string().max(200).optional(),
      category: z.enum(PROJECT_CATEGORIES).optional(),
      original_request: z.string().min(3, 'Please paste or enter a project request.').max(50000),
      language: z.string().max(60).optional(),
      notes: z.string().max(10000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid project payload.' });
      return;
    }

    const db = getDb();
    const id = newId('prj');
    const now = new Date().toISOString();
    const category = parsed.data.category ?? 'Other';
    const title = parsed.data.title?.trim() || 'New Project Brief';
    const initialState = createEmptyProjectState(parsed.data.original_request, category, title);
    const stateJson = JSON.stringify(initialState);

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO projects (id, user_id, title, category, status, is_archived, language, original_request, freelancer_interpretation, notes, state_json, current_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Draft', 0, ?, ?, '', ?, ?, 1, ?, ?)`
      ).run(
        id,
        req.user!.id,
        title,
        category,
        parsed.data.language?.trim() || 'English',
        parsed.data.original_request,
        parsed.data.notes?.trim() || '',
        stateJson,
        now,
        now
      );

      db.prepare(
        'INSERT INTO brief_versions (id, project_id, version_number, label, summary, state_json, created_at) VALUES (?, ?, 1, ?, ?, ?, ?)'
      ).run(newId('ver'), id, 'Initial Draft', 'Original client request captured prior to AI analysis.', stateJson, now);

      addActivityAndLedger(id, 'Project Created', `Created draft project "${title}".`, {
        eventType: 'Original Decision',
        title: 'Original Client Request Captured',
        detail: `Preserved ${parsed.data.original_request.length} characters verbatim.`,
        sourceRef: 'Original Request',
      });
    });
    tx();

    const row = getOwnedProjectRow(id, req.user!.id)!;
    res.status(201).json({ project: hydrateFullProject(row) });
  });

  app.get('/api/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ project: hydrateFullProject(row) });
  });

  app.patch('/api/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const schema = z.object({
      title: z.string().min(1).max(200).optional(),
      category: z.enum(PROJECT_CATEGORIES).optional(),
      status: z
        .enum([
          'Draft',
          'Analyzed',
          'Awaiting Clarification',
          'Needs Clarification',
          'In Review',
          'Awaiting Approval',
          'Approved',
          'Ready to Start',
          'Archived',
        ])
        .optional(),
      is_archived: z.number().int().min(0).max(1).optional(),
      language: z.string().max(60).optional(),
      freelancer_interpretation: z.string().max(30000).optional(),
      notes: z.string().max(30000).optional(),
      state: z.any().optional(),
      saveVersionLabel: z.string().max(120).optional(),
      activityMessage: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project update payload.' });
      return;
    }

    const db = getDb();
    const now = new Date().toISOString();
    let nextState = JSON.parse(row.state_json) as ProjectState;
    let nextVersion = row.current_version;

    if (parsed.data.state) {
      const incoming = parsed.data.state as ProjectState;
      nextState = enforceAssumptionFirewall(
        row.original_request,
        incoming,
        getApprovedClientResponses(incoming),
        { isAiPass: false }
      );
    }

    const nextTitle = parsed.data.title?.trim() ?? nextState.metadata.title ?? row.title;
    if (nextState.metadata) {
      nextState.metadata.title = nextTitle;
      if (parsed.data.category) nextState.metadata.category = parsed.data.category;
    }
    const nextCategory = parsed.data.category ?? nextState.metadata.category ?? row.category;
    const nextStatus = parsed.data.status ?? row.status;
    const nextArchived = parsed.data.is_archived ?? row.is_archived;
    const nextLang = parsed.data.language ?? row.language;
    const nextInterp = parsed.data.freelancer_interpretation ?? row.freelancer_interpretation;
    const nextNotes = parsed.data.notes ?? row.notes;
    const stateJson = JSON.stringify(nextState);

    const tx = db.transaction(() => {
      if (parsed.data.saveVersionLabel) {
        nextVersion += 1;
        db.prepare(
          'INSERT INTO brief_versions (id, project_id, version_number, label, summary, state_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(
          newId('ver'),
          row.id,
          nextVersion,
          parsed.data.saveVersionLabel,
          parsed.data.activityMessage ?? 'Saved edited brief snapshot.',
          stateJson,
          now
        );
      }

      db.prepare(
        `UPDATE projects SET title = ?, category = ?, status = ?, is_archived = ?, language = ?,
         freelancer_interpretation = ?, notes = ?, state_json = ?, current_version = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(
        nextTitle,
        nextCategory,
        nextStatus,
        nextArchived,
        nextLang,
        nextInterp,
        nextNotes,
        stateJson,
        nextVersion,
        now,
        row.id,
        req.user!.id
      );

      if (parsed.data.activityMessage) {
        addActivityAndLedger(row.id, 'Brief Updated', parsed.data.activityMessage);
      }
    });
    tx();

    const updated = getOwnedProjectRow(row.id, req.user!.id)!;
    const hydrated = hydrateFullProject(updated);
    recordReadinessSnapshot(row.id, hydrated.current_version, hydrated.readiness);
    res.json({ project: hydrated });
  });

  app.post('/api/projects/:id/duplicate', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const db = getDb();
    const newProjId = newId('prj');
    const now = new Date().toISOString();
    const copyTitle = `${row.title} (Copy)`;
    const state = JSON.parse(row.state_json) as ProjectState;
    state.metadata.title = copyTitle;
    const stateJson = JSON.stringify(state);

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO projects (id, user_id, title, category, status, is_archived, language, original_request, freelancer_interpretation, notes, state_json, current_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Draft', 0, ?, ?, ?, ?, ?, 1, ?, ?)`
      ).run(
        newProjId,
        req.user!.id,
        copyTitle,
        row.category,
        row.language,
        row.original_request,
        row.freelancer_interpretation,
        row.notes,
        stateJson,
        now,
        now
      );

      db.prepare(
        'INSERT INTO brief_versions (id, project_id, version_number, label, summary, state_json, created_at) VALUES (?, ?, 1, ?, ?, ?, ?)'
      ).run(newId('ver'), newProjId, 'Duplicated Project', `Duplicated from "${row.title}".`, stateJson, now);

      addActivityAndLedger(newProjId, 'Project Duplicated', `Duplicated from "${row.title}".`);
    });
    tx();

    const created = getOwnedProjectRow(newProjId, req.user!.id)!;
    res.status(201).json({ project: hydrateFullProject(created) });
  });

  app.delete('/api/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const info = db.prepare('DELETE FROM projects WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/projects/:id/restore-version', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const schema = z.object({ versionId: z.string() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Version ID is required.' });
      return;
    }

    const db = getDb();
    const ver = db
      .prepare('SELECT * FROM brief_versions WHERE id = ? AND project_id = ?')
      .get(parsed.data.versionId, row.id) as BriefVersionRecord | undefined;
    if (!ver) {
      res.status(404).json({ error: 'Version not found.' });
      return;
    }

    const now = new Date().toISOString();
    const nextVersion = row.current_version + 1;
    const restoredState = JSON.parse(ver.state_json) as ProjectState;

    const tx = db.transaction(() => {
      db.prepare(
        'INSERT INTO brief_versions (id, project_id, version_number, label, summary, state_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(
        newId('ver'),
        row.id,
        nextVersion,
        `Restored from v${ver.version_number}`,
        `Restored state from "${ver.label}" (v${ver.version_number}).`,
        ver.state_json,
        now
      );

      db.prepare(
        'UPDATE projects SET title = ?, category = ?, state_json = ?, current_version = ?, updated_at = ? WHERE id = ?'
      ).run(restoredState.metadata.title, restoredState.metadata.category, ver.state_json, nextVersion, now, row.id);

      addActivityAndLedger(row.id, 'Version Restored', `Restored project state from v${ver.version_number}.`, {
        eventType: 'Requirement Update',
        title: `Restored Version v${ver.version_number}`,
        detail: `Created v${nextVersion} from "${ver.label}".`,
        sourceRef: `Version v${ver.version_number}`,
      });
    });
    tx();

    res.json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
  });

  app.post('/api/projects/:id/freeze', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      db.prepare('UPDATE projects SET frozen_at = ?, frozen_state_json = ?, updated_at = ? WHERE id = ?').run(
        now,
        row.state_json,
        now,
        row.id
      );
      addActivityAndLedger(row.id, 'Scope Frozen', `Scope snapshot frozen at version v${row.current_version}.`, {
        eventType: 'Scope Freeze',
        title: `Scope Freeze Snapshot (v${row.current_version})`,
        detail: 'Baseline scope snapshot locked for drift monitoring.',
        sourceRef: `Version v${row.current_version}`,
      });
    });
    tx();
    res.json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
  });

  app.get('/api/projects/:id/drift', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const frozenState = row.frozen_state_json ? (JSON.parse(row.frozen_state_json) as ProjectState) : null;
    const currentState = JSON.parse(row.state_json) as ProjectState;
    res.json({ drift: computeScopeDrift(frozenState, currentState), frozenAt: row.frozen_at });
  });

  app.post('/api/projects/:id/approvals', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const schema = z.object({
      approvingParty: z.string().min(2).max(160),
      role: z.string().min(2).max(80),
      notes: z.string().max(1000).optional(),
      status: z.enum(['Approved', 'Conditionally Approved', 'Revoked']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Approving party name, role, and status are required.' });
      return;
    }

    const db = getDb();
    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      db.prepare(
        'INSERT INTO approval_records (id, project_id, version_number, approving_party, role, notes, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        newId('apr'),
        row.id,
        row.current_version,
        parsed.data.approvingParty.trim(),
        parsed.data.role.trim(),
        parsed.data.notes?.trim() || '',
        parsed.data.status,
        now
      );

      if (parsed.data.status === 'Approved') {
        db.prepare("UPDATE projects SET status = 'Approved', updated_at = ? WHERE id = ?").run(now, row.id);
      }

      addActivityAndLedger(
        row.id,
        `Approval Recorded (${parsed.data.status})`,
        `${parsed.data.approvingParty} (${parsed.data.role}) recorded "${parsed.data.status}" for v${row.current_version}.`,
        {
          eventType: 'Approval Event',
          title: `Manual Approval: ${parsed.data.status}`,
          detail: `Recorded by ${parsed.data.approvingParty} (${parsed.data.role}) on v${row.current_version}. ${parsed.data.notes ?? ''}`,
          sourceRef: `Version v${row.current_version}`,
        }
      );
    });
    tx();

    res.status(201).json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
  });

  app.post('/api/projects/:id/decisions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const schema = z.object({
      eventType: z.enum([
        'Original Decision',
        'Client Answer',
        'Requirement Update',
        'Scope Change',
        'Approval Event',
        'Rejected Suggestion',
        'Risk Resolution',
        'Scope Freeze',
      ]),
      title: z.string().min(2).max(200),
      detail: z.string().min(2).max(2000),
      sourceRef: z.string().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid decision entry.' });
      return;
    }
    addActivityAndLedger(row.id, parsed.data.title, parsed.data.detail, {
      eventType: parsed.data.eventType,
      title: parsed.data.title,
      detail: parsed.data.detail,
      sourceRef: parsed.data.sourceRef,
    });
    res.status(201).json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
  });

  // ---------------------------------------------------------------------------
  // AI INTELLIGENCE ROUTES
  // ---------------------------------------------------------------------------
  app.post(
    '/api/projects/:id/ai/analyze',
    requireAuth,
    rateLimit(15, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      const schema = z.object({
        preferredCategory: z.enum(PROJECT_CATEGORIES).optional(),
        targetBriefLanguage: z.string().max(60).optional(),
        bypassCache: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body ?? {});
      const preferredCategory = parsed.success ? parsed.data.preferredCategory : undefined;
      const targetBriefLanguage = parsed.success ? parsed.data.targetBriefLanguage : 'Same as request';
      const bypassCache = parsed.success ? Boolean(parsed.data.bypassCache) : false;

      const db = getDb();
      const currentState = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);

      try {
        const analyzedState = await analyzeClientRequest(
          row.original_request,
          preferredCategory ?? (row.category !== 'Other' ? row.category : undefined),
          targetBriefLanguage,
          { userId: req.user!.id, projectId: row.id, bypassCache }
        );

        // Preserve user custom rules, prior docs, timeline, proposal, notes when re-analyzing
        analyzedState.customRules = currentState.customRules ?? [];
        analyzedState.definitionOfDoneSpecs = currentState.definitionOfDoneSpecs ?? [];
        analyzedState.timelinePlan = currentState.timelinePlan ?? null;
        analyzedState.proposalDocument = currentState.proposalDocument ?? null;
        analyzedState.handoffPackage = currentState.handoffPackage ?? null;
        analyzedState.meetingNotesHistory = currentState.meetingNotesHistory ?? [];
        analyzedState.clientSimSession = currentState.clientSimSession ?? null;
        analyzedState.analysisVersion = (currentState.analysisVersion ?? 0) + 1;

        const now = new Date().toISOString();
        const nextVersion = row.current_version + 1;
        const nextStatus: ProjectStatus =
          analyzedState.questions.some((q) => q.priority === 'Critical')
            ? 'Awaiting Clarification'
            : analyzedState.questions.length > 0
              ? 'Needs Clarification'
              : 'Analyzed';
        const stateJson = JSON.stringify(analyzedState);

        const tx = db.transaction(() => {
          db.prepare(
            `UPDATE projects SET title = ?, category = ?, status = ?, language = ?, state_json = ?, current_version = ?, updated_at = ?
             WHERE id = ?`
          ).run(
            analyzedState.metadata.title,
            analyzedState.metadata.category,
            nextStatus,
            analyzedState.metadata.detectedLanguage || row.language,
            stateJson,
            nextVersion,
            now,
            row.id
          );

          db.prepare(
            'INSERT INTO analysis_runs (id, project_id, model_name, input_snapshot, output_summary, firewall_interventions, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(
            newId('run'),
            row.id,
            analyzedState.lastAnalysisModel || 'gemini-4-hydrogen',
            row.original_request.slice(0, 1000),
            `Confirmed: ${analyzedState.requirements.filter((r) => r.classification === 'CONFIRMED').length}, Unclear: ${analyzedState.requirements.filter((r) => r.classification === 'UNCLEAR').length}, Missing: ${analyzedState.requirements.filter((r) => r.classification === 'MISSING').length}`,
            analyzedState.firewallLogs.length,
            now
          );

          db.prepare(
            'INSERT INTO brief_versions (id, project_id, version_number, label, summary, state_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(
            newId('ver'),
            row.id,
            nextVersion,
            `AI Analysis v${analyzedState.analysisVersion}`,
            `Extracted ${analyzedState.requirements.length} requirements, ${analyzedState.ambiguities.length} ambiguities, and ${analyzedState.questions.length} clarification questions.`,
            stateJson,
            now
          );

          addActivityAndLedger(
            row.id,
            'AI Analysis Completed',
            `Analyzed request under "${analyzedState.metadata.category}" using ${analyzedState.lastAnalysisModel ?? 'AI'}. Firewall checks logged: ${analyzedState.firewallLogs.length}.`
          );
        });
        tx();

        const full = hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!);
        recordReadinessSnapshot(row.id, full.current_version, full.readiness);
        res.json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Analysis failed.';
        const isServiceUnavailable =
          err instanceof AiServiceError && (err.statusCode === 503 || err.statusCode === 429 || err.statusCode === 504);

        // Preserve any previous requirements/analysis intact! Only record status & error message.
        const preservedState: ProjectState = {
          ...currentState,
          analysisStatus: isServiceUnavailable ? 'unavailable' : 'failed',
          lastAnalysisError: message,
        };
        db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(preservedState),
          new Date().toISOString(),
          row.id
        );

        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: message });
      }
    }
  );

  app.post('/api/projects/:id/ai/audit', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const currentState = JSON.parse(row.state_json) as ProjectState;
    const approvedAnswers = getApprovedClientResponses(currentState);
    const deterministicFindings = runDeterministicQualityAudit(
      row.original_request,
      currentState,
      approvedAnswers
    );

    let aiFindings: Awaited<ReturnType<typeof runAiBriefAudit>> = [];
    let aiNotice: string | null = null;

    if (req.body?.includeAi !== false) {
      try {
        aiFindings = await runAiBriefAudit(row.original_request, currentState, approvedAnswers);
      } catch (err: unknown) {
        aiNotice = err instanceof Error ? err.message : 'AI audit pass unavailable; deterministic audit completed.';
      }
    }

    // Merge findings deduplicating identical titles
    const combined = [...deterministicFindings];
    for (const af of aiFindings) {
      if (!combined.some((df) => df.finding.toLowerCase() === af.finding.toLowerCase())) {
        combined.push(af);
      }
    }

    const report = buildAuditReport(combined);
    const nextState: ProjectState = { ...currentState, lastAuditReport: report };
    const db = getDb();
    const now = new Date().toISOString();

    db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextState),
      now,
      row.id
    );
    addActivityAndLedger(row.id, 'Quality Lab Audit', report.summary);

    res.json({
      project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!),
      report,
      aiNotice,
    });
  });

  app.post(
    '/api/projects/:id/ai/map-response',
    requireAuth,
    rateLimit(25, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      const schema = z.object({
        questionId: z.string().min(1),
        responseText: z.string().min(1).max(10000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Question ID and client response text are required.' });
        return;
      }

      const state = JSON.parse(row.state_json) as ProjectState;
      const question = state.questions.find((q) => q.id === parsed.data.questionId);
      if (!question) {
        res.status(404).json({ error: 'Clarification question not found.' });
        return;
      }

      try {
        const proposal = await mapClientClarificationResponse(question, parsed.data.responseText.trim(), state);
        const nextState: ProjectState = {
          ...state,
          clientResponseProposals: [proposal, ...state.clientResponseProposals],
        };
        const db = getDb();
        db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(nextState),
          new Date().toISOString(),
          row.id
        );
        addActivityAndLedger(
          row.id,
          'Client Response Mapped for Review',
          `Mapped client answer to ${question.id} (awaiting human review before brief update).`
        );
        res.json({
          proposal,
          project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!),
        });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Failed to map client response.' });
      }
    }
  );

  app.post('/api/projects/:id/ai/apply-response-proposal', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const schema = z.object({
      proposalId: z.string().min(1),
      action: z.enum(['apply', 'reject']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Proposal ID and action are required.' });
      return;
    }

    const db = getDb();
    const state = JSON.parse(row.state_json) as ProjectState;
    const proposal = state.clientResponseProposals.find((p) => p.id === parsed.data.proposalId);
    if (!proposal) {
      res.status(404).json({ error: 'Response proposal not found.' });
      return;
    }

    const now = new Date().toISOString();

    if (parsed.data.action === 'reject') {
      proposal.status = 'rejected';
      db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(state),
        now,
        row.id
      );
      addActivityAndLedger(row.id, 'Response Proposal Rejected', `Rejected proposed mapping for ${proposal.questionId}.`, {
        eventType: 'Rejected Suggestion',
        title: `Rejected Clarification Mapping (${proposal.questionId})`,
        detail: proposal.resolvedSummary,
        sourceRef: proposal.questionId,
      });
      res.json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      return;
    }

    // Apply after human confirmation inside a transaction
    proposal.status = 'applied';
    const q = state.questions.find((item) => item.id === proposal.questionId);
    if (q) {
      q.answered = true;
      q.clientResponse = proposal.rawResponse;
      q.responseRecordedAt = now;
    }

    for (const upd of proposal.proposedUpdates) {
      const targetReq = state.requirements.find((r) => r.id === upd.requirementId);
      if (targetReq) {
        targetReq.classification = upd.proposedClassification;
        targetReq.description = upd.proposedDescription;
        targetReq.lifecycleStatus = upd.proposedClassification === 'CONFIRMED' ? 'Clarified' : 'Needs clarification';
        targetReq.isAiSuggestion = upd.proposedClassification === 'MISSING';
        targetReq.sourceRef = {
          ...targetReq.sourceRef,
          quote: upd.sourceQuote || proposal.rawResponse,
          sentence: proposal.rawResponse,
          sourceType: 'client_response',
          sourceLabel: `Client Clarification (${proposal.questionId})`,
        };
        targetReq.evidenceStrength = upd.proposedClassification === 'CONFIRMED' ? 'Strong' : 'Weak';
      }
    }

    const firewalled = enforceAssumptionFirewall(
      row.original_request,
      state,
      getApprovedClientResponses(state),
      { isAiPass: false }
    );
    firewalled.briefSections = buildDefaultBriefSections(firewalled);

    const nextVersion = row.current_version + 1;
    const stateJson = JSON.stringify(firewalled);

    const tx = db.transaction(() => {
      db.prepare(
        'INSERT INTO brief_versions (id, project_id, version_number, label, summary, state_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(
        newId('ver'),
        row.id,
        nextVersion,
        `Clarification Applied (${proposal.questionId})`,
        proposal.resolvedSummary,
        stateJson,
        now
      );

      db.prepare('UPDATE projects SET state_json = ?, current_version = ?, updated_at = ? WHERE id = ?').run(
        stateJson,
        nextVersion,
        now,
        row.id
      );

      addActivityAndLedger(
        row.id,
        'Client Clarification Applied',
        `Applied client answer for ${proposal.questionId}: ${proposal.resolvedSummary}`,
        {
          eventType: 'Client Answer',
          title: `Clarification Resolved (${proposal.questionId})`,
          detail: `${proposal.extractedAnswer} | Remaining unresolved: ${proposal.unresolvedRemains || 'None'}`,
          sourceRef: `Client Response to ${proposal.questionId}`,
        }
      );
    });
    tx();

    res.json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
  });

  app.post(
    '/api/projects/:id/ai/what-if',
    requireAuth,
    rateLimit(20, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const schema = z.object({ scenario: z.string().min(3).max(2000) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please describe the scenario to simulate.' });
        return;
      }

      try {
        const state = JSON.parse(row.state_json) as ProjectState;
        const sim = await runWhatIfSimulation(parsed.data.scenario.trim(), row.original_request, state);
        const nextState: ProjectState = {
          ...state,
          whatIfScenarios: [sim, ...state.whatIfScenarios].slice(0, 15),
        };
        const db = getDb();
        db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(nextState),
          new Date().toISOString(),
          row.id
        );
        res.json({
          scenario: sim,
          project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!),
        });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Simulation failed.' });
      }
    }
  );

  app.post(
    '/api/projects/:id/ai/scope-change',
    requireAuth,
    rateLimit(20, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const schema = z.object({ changeRequestText: z.string().min(4).max(10000) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter the proposed scope change request.' });
        return;
      }

      try {
        const state = JSON.parse(row.state_json) as ProjectState;
        const proposal = await analyzeScopeChange(parsed.data.changeRequestText.trim(), state);
        const nextState: ProjectState = {
          ...state,
          scopeChanges: [proposal, ...state.scopeChanges],
        };
        const db = getDb();
        db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(nextState),
          new Date().toISOString(),
          row.id
        );
        addActivityAndLedger(
          row.id,
          'Scope Change Impact Analyzed',
          'Generated scope change impact report (awaiting human confirmation).'
        );
        res.json({
          scopeChange: proposal,
          project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!),
        });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Scope change analysis failed.' });
      }
    }
  );

  app.post('/api/projects/:id/ai/apply-scope-change', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const schema = z.object({
      changeId: z.string().min(1),
      action: z.enum(['apply', 'reject']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Change ID and action required.' });
      return;
    }

    const db = getDb();
    const state = JSON.parse(row.state_json) as ProjectState;
    const change = state.scopeChanges.find((c) => c.id === parsed.data.changeId);
    if (!change) {
      res.status(404).json({ error: 'Scope change proposal not found.' });
      return;
    }

    const now = new Date().toISOString();
    if (parsed.data.action === 'reject') {
      change.status = 'rejected';
      db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(state),
        now,
        row.id
      );
      addActivityAndLedger(row.id, 'Scope Change Rejected', `Rejected change request: ${change.requestText.slice(0, 120)}`, {
        eventType: 'Rejected Suggestion',
        title: `Scope Change Rejected (${change.id})`,
        detail: change.requestText,
        sourceRef: change.id,
      });
      res.json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      return;
    }

    change.status = 'applied';
    let nextReqSeq = state.requirements.length + 1;
    for (const newReqText of change.newRequirements) {
      state.requirements.push({
        id: `REQ-${String(nextReqSeq++).padStart(3, '0')}`,
        title: newReqText.slice(0, 80),
        description: newReqText,
        domain: 'Functional',
        classification: 'CONFIRMED',
        lifecycleStatus: 'Clarified',
        evidenceStrength: 'Strong',
        sourceRef: {
          id: `SRC-${Date.now()}-${nextReqSeq}`,
          quote: change.requestText,
          sentence: change.requestText,
          startIndex: null,
          endIndex: null,
          sourceType: 'scope_change',
          sourceLabel: `Approved Scope Change (${change.id})`,
        },
        explanation: 'Added from human-confirmed scope change request.',
        whyItMatters: 'Approved post-brief scope expansion.',
        suggestedQuestion: null,
        relatedIds: [],
        priority: 'High',
        priorityProposedByAi: false,
        priorityBasis: 'Confirmed via Scope Change Request',
        completenessMissing: [],
        testabilityNote: null,
        feasibilityNote: null,
        atomicitySuggestion: null,
        isAiSuggestion: false,
      });
    }
    let nextQSeq = state.questions.length + 1;
    for (const nq of change.newQuestions) {
      state.questions.push({
        id: `CLQ-${String(nextQSeq++).padStart(3, '0')}`,
        question: nq,
        priority: 'Important',
        group: 'Project scope',
        linkedRequirementId: null,
        sourceReason: `Generated from Scope Change ${change.id}`,
        answered: false,
        clientResponse: null,
        responseRecordedAt: null,
        isCustom: false,
      });
    }

    state.briefSections = buildDefaultBriefSections(state);
    const nextVersion = row.current_version + 1;
    const stateJson = JSON.stringify(state);

    const tx = db.transaction(() => {
      db.prepare(
        'INSERT INTO brief_versions (id, project_id, version_number, label, summary, state_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(
        newId('ver'),
        row.id,
        nextVersion,
        `Scope Change Applied (${change.id})`,
        `Added ${change.newRequirements.length} requirement(s) from confirmed change request.`,
        stateJson,
        now
      );

      db.prepare('UPDATE projects SET state_json = ?, current_version = ?, updated_at = ? WHERE id = ?').run(
        stateJson,
        nextVersion,
        now,
        row.id
      );

      addActivityAndLedger(
        row.id,
        'Scope Change Applied',
        `Applied confirmed scope change (${change.id}).`,
        {
          eventType: 'Scope Change',
          title: `Confirmed Scope Change (${change.id})`,
          detail: change.requestText,
          sourceRef: change.id,
        }
      );
    });
    tx();

    res.json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
  });

  app.post(
    '/api/projects/:id/ai/message',
    requireAuth,
    rateLimit(25, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const schema = z.object({
        messageType: z.string().min(2).max(100),
        tone: z.enum(['Professional', 'Friendly', 'Formal', 'Concise']),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Message type and tone are required.' });
        return;
      }
      try {
        const state = JSON.parse(row.state_json) as ProjectState;
        const message = await generateClientCommunication(parsed.data.messageType, parsed.data.tone, state);
        res.json({ message });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Failed to generate client message.' });
      }
    }
  );

  app.post(
    '/api/projects/:id/ai/expectations',
    requireAuth,
    rateLimit(15, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const schema = z.object({ freelancerInterpretation: z.string().max(20000).optional() });
      const parsed = schema.safeParse(req.body ?? {});
      const interpretation = parsed.success
        ? parsed.data.freelancerInterpretation ?? row.freelancer_interpretation
        : row.freelancer_interpretation;

      try {
        const state = JSON.parse(row.state_json) as ProjectState;
        const comparison = await analyzeExpectationAndDisagreements(row.original_request, interpretation, state);
        const nextState: ProjectState = { ...state, expectationComparison: comparison };
        const db = getDb();
        db.prepare(
          'UPDATE projects SET freelancer_interpretation = ?, state_json = ?, updated_at = ? WHERE id = ?'
        ).run(interpretation, JSON.stringify(nextState), new Date().toISOString(), row.id);
        res.json({
          comparison,
          project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!),
        });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Expectation comparison failed.' });
      }
    }
  );

  app.post(
    '/api/projects/:id/ai/translate',
    requireAuth,
    rateLimit(15, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const schema = z.object({ targetLanguage: z.string().min(2).max(60) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Target language is required.' });
        return;
      }
      try {
        const state = JSON.parse(row.state_json) as ProjectState;
        const translatedSections = await translateBriefSections(parsed.data.targetLanguage.trim(), state);
        const nextState: ProjectState = { ...state, briefSections: translatedSections };
        const db = getDb();
        db.prepare('UPDATE projects SET language = ?, state_json = ?, updated_at = ? WHERE id = ?').run(
          parsed.data.targetLanguage.trim(),
          JSON.stringify(nextState),
          new Date().toISOString(),
          row.id
        );
        addActivityAndLedger(row.id, 'Brief Translated', `Translated brief sections to ${parsed.data.targetLanguage}.`);
        res.json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Brief translation failed.' });
      }
    }
  );

  app.post(
    '/api/projects/:id/ai/document',
    requireAuth,
    rateLimit(20, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const schema = z.object({
        docType: z.enum(['Kickoff Checklist', 'Handover Document', 'Client Proposal', 'Closure Report']),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Valid document type is required.' });
        return;
      }
      try {
        const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
        const content = await generateProjectDocument(parsed.data.docType, state, {
          userId: req.user!.id,
          projectId: row.id,
        });
        res.json({ docType: parsed.data.docType, content });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Document generation failed.' });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // FEATURE 2: AI PROJECT COPILOT
  // ---------------------------------------------------------------------------
  app.get('/api/projects/:id/ai/copilot', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const project = hydrateFullProject(row);
    res.json({ messages: project.copilotMessages });
  });

  app.post(
    '/api/projects/:id/ai/copilot',
    requireAuth,
    rateLimit(30, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const schema = z.object({ question: z.string().min(2).max(4000) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter a question for the AI Project Copilot.' });
        return;
      }

      const project = hydrateFullProject(row);
      const db = getDb();
      const questionText = parsed.data.question.trim();

      try {
        const readinessSummary = `${project.readiness.status} — Score ${project.readiness.score?.score ?? 0}/100 (${project.readiness.score?.band ?? 'Incomplete'}). Blockers: ${project.readiness.blockers.map((b) => b.reason).slice(0, 4).join('; ') || 'None'}`;
        const reply = await runProjectCopilotChat(
          questionText,
          row.original_request,
          project.state,
          project.copilotMessages,
          readinessSummary,
          { userId: req.user!.id, projectId: row.id }
        );

        const now = new Date().toISOString();
        const assistantTime = new Date(Date.now() + 2).toISOString();
        const tx = db.transaction(() => {
          db.prepare(
            'INSERT INTO ai_conversations (id, project_id, user_id, role, content, suggested_actions_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(newId('cop'), row.id, req.user!.id, 'user', questionText, '[]', now);

          db.prepare(
            'INSERT INTO ai_conversations (id, project_id, user_id, role, content, suggested_actions_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(
            newId('cop'),
            row.id,
            req.user!.id,
            'assistant',
            reply.answer,
            JSON.stringify(reply.suggestedActions),
            assistantTime
          );
        });
        tx();

        const updated = hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!);
        res.json({ messages: updated.copilotMessages, project: updated });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Copilot failed to respond.' });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // FEATURE 11: MULTI-AGENT PROJECT REVIEW
  // ---------------------------------------------------------------------------
  app.post(
    '/api/projects/:id/ai/multi-agent',
    requireAuth,
    rateLimit(10, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
      try {
        const review = await runMultiAgentProjectReview(row.original_request, state, {
          userId: req.user!.id,
          projectId: row.id,
        });
        const nextState: ProjectState = { ...state, multiAgentReview: review };
        const db = getDb();
        const now = new Date().toISOString();
        const tx = db.transaction(() => {
          db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
            JSON.stringify(nextState),
            now,
            row.id
          );
          db.prepare(
            'INSERT INTO agent_analyses (id, project_id, model_name, provider, coordinator_summary, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(
            newId('marev'),
            row.id,
            review.modelUsed,
            review.providerUsed,
            review.coordinatorSummary,
            JSON.stringify(review),
            now
          );
          addActivityAndLedger(
            row.id,
            'Multi-Agent Review Completed',
            `6 specialized AI agents + Coordinator reviewed the project (${review.modelUsed}).`
          );
        });
        tx();
        res.json({ review, project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Multi-Agent Review failed.' });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // FEATURE 9: AI CHANGE IMPACT ANALYZER (BEFORE VS AFTER REQUEST)
  // ---------------------------------------------------------------------------
  app.post(
    '/api/projects/:id/ai/change-impact',
    requireAuth,
    rateLimit(15, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const schema = z.object({ updatedRequestText: z.string().min(10).max(50000) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please paste the updated client request (minimum 10 characters).' });
        return;
      }
      const project = hydrateFullProject(row);
      try {
        const report = await analyzeRequestChangeImpact(
          row.original_request,
          parsed.data.updatedRequestText.trim(),
          project.state,
          project.readiness.score?.score ?? 0,
          { userId: req.user!.id, projectId: row.id }
        );
        const nextState: ProjectState = {
          ...project.state,
          changeImpactReports: [report, ...(project.state.changeImpactReports ?? [])].slice(0, 15),
        };
        const db = getDb();
        const now = new Date().toISOString();
        db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(nextState),
          now,
          row.id
        );
        db.prepare(
          'INSERT INTO project_scenarios (id, project_id, scenario_type, scenario_text, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(newId('scn'), row.id, 'change_impact', parsed.data.updatedRequestText.slice(0, 2000), JSON.stringify(report), now);
        addActivityAndLedger(row.id, 'Change Impact Analyzed', `Compared updated client request against v${row.current_version}.`);
        res.json({ report, project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Change impact analysis failed.' });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // FEATURE 7: AI CLIENT CONVERSATION SIMULATOR
  // ---------------------------------------------------------------------------
  app.post(
    '/api/projects/:id/ai/client-sim',
    requireAuth,
    rateLimit(30, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const schema = z.object({
        focusTopic: z.string().min(2).max(100),
        message: z.string().min(2).max(4000),
        reset: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Focus topic and message are required.' });
        return;
      }

      const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
      const existingSession = parsed.data.reset ? null : state.clientSimSession;
      const priorTurns = existingSession?.turns ?? [];

      try {
        const reply = await runClientConversationTurn(
          parsed.data.focusTopic,
          parsed.data.message.trim(),
          row.original_request,
          state,
          priorTurns,
          { userId: req.user!.id, projectId: row.id }
        );

        const now = new Date().toISOString();
        const nextTurns = [
          ...priorTurns,
          {
            id: newId('simt'),
            role: 'freelancer' as const,
            message: parsed.data.message.trim(),
            focusTopic: parsed.data.focusTopic,
            createdAt: now,
          },
          {
            id: newId('simt'),
            role: 'client' as const,
            message: reply.clientReply,
            focusTopic: parsed.data.focusTopic,
            createdAt: new Date(Date.now() + 2).toISOString(),
          },
        ];

        const nextSession = {
          id: existingSession?.id ?? newId('csim'),
          focusTopic: parsed.data.focusTopic,
          turns: nextTurns,
          report: existingSession?.report ?? null,
          updatedAt: now,
        };

        const nextState: ProjectState = { ...state, clientSimSession: nextSession };
        const db = getDb();
        db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(nextState),
          now,
          row.id
        );

        res.json({ session: nextSession, project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Client simulation turn failed.' });
      }
    }
  );

  app.post(
    '/api/projects/:id/ai/client-sim/report',
    requireAuth,
    rateLimit(15, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
      const session = state.clientSimSession;
      if (!session || session.turns.length === 0) {
        res.status(400).json({ error: 'Start a practice conversation before generating a Meeting Prep Report.' });
        return;
      }
      try {
        const report = await evaluateClientConversation(session.focusTopic, session.turns, state, {
          userId: req.user!.id,
          projectId: row.id,
        });
        const nextSession = { ...session, report, updatedAt: new Date().toISOString() };
        const nextState: ProjectState = { ...state, clientSimSession: nextSession };
        const db = getDb();
        db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(nextState),
          new Date().toISOString(),
          row.id
        );
        res.json({ report, project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Failed to generate Meeting Preparation Report.' });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // FEATURE 19: DEFINITION OF DONE GENERATOR
  // ---------------------------------------------------------------------------
  app.post(
    '/api/projects/:id/ai/definition-of-done',
    requireAuth,
    rateLimit(20, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const schema = z.object({ requirementId: z.string().min(1) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Requirement ID is required.' });
        return;
      }
      const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
      const targetReq = state.requirements.find((r) => r.id === parsed.data.requirementId);
      if (!targetReq) {
        res.status(404).json({ error: 'Requirement not found.' });
        return;
      }
      try {
        const dod = await generateDefinitionOfDone(targetReq, state, {
          userId: req.user!.id,
          projectId: row.id,
        });
        const existingSpecs = (state.definitionOfDoneSpecs ?? []).filter(
          (s) => s.requirementId !== targetReq.id
        );
        const nextState: ProjectState = {
          ...state,
          definitionOfDoneSpecs: [dod, ...existingSpecs],
        };
        const db = getDb();
        db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(nextState),
          new Date().toISOString(),
          row.id
        );
        addActivityAndLedger(row.id, 'Definition of Done Generated', `Generated measurable DoD spec for ${targetReq.id}.`);
        res.json({ dod, project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Definition of Done generation failed.' });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // FEATURE 20: AI MEETING-TO-BRIEF CONVERTER
  // ---------------------------------------------------------------------------
  app.post(
    '/api/projects/:id/ai/meeting-notes',
    requireAuth,
    rateLimit(15, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const schema = z.object({ rawNotes: z.string().min(10).max(50000) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please paste meeting notes or a call transcript (min 10 characters).' });
        return;
      }
      const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
      try {
        const extraction = await extractMeetingNotesToBrief(parsed.data.rawNotes.trim(), state, {
          userId: req.user!.id,
          projectId: row.id,
        });
        const nextState: ProjectState = {
          ...state,
          meetingNotesHistory: [extraction, ...(state.meetingNotesHistory ?? [])],
        };
        const db = getDb();
        const now = new Date().toISOString();
        db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(nextState),
          now,
          row.id
        );
        db.prepare(
          'INSERT INTO meeting_notes (id, project_id, raw_notes, extraction_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(extraction.id, row.id, extraction.rawNotes, JSON.stringify(extraction), 'pending_review', now);
        addActivityAndLedger(row.id, 'Meeting Notes Extracted', 'Extracted structured requirements and questions from meeting notes (pending review).');
        res.json({ extraction, project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Meeting notes extraction failed.' });
      }
    }
  );

  app.post('/api/projects/:id/ai/apply-meeting-notes', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const schema = z.object({
      extractionId: z.string().min(1),
      action: z.enum(['apply', 'discard']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Extraction ID and action required.' });
      return;
    }

    const db = getDb();
    const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
    const target = (state.meetingNotesHistory ?? []).find((m) => m.id === parsed.data.extractionId);
    if (!target) {
      res.status(404).json({ error: 'Meeting notes extraction not found.' });
      return;
    }

    const now = new Date().toISOString();
    if (parsed.data.action === 'discard') {
      target.status = 'discarded';
      db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(state), now, row.id);
      db.prepare("UPDATE meeting_notes SET status = 'discarded' WHERE id = ?").run(target.id);
      res.json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      return;
    }

    target.status = 'applied';
    let nextReqSeq = state.requirements.length + 1;
    for (const nr of target.newRequirements) {
      state.requirements.push({
        id: `REQ-${String(nextReqSeq++).padStart(3, '0')}`,
        title: nr.slice(0, 80),
        description: nr,
        domain: 'Functional',
        classification: 'CONFIRMED',
        lifecycleStatus: 'Clarified',
        evidenceStrength: 'Strong',
        confidence: 88,
        sourceRef: {
          id: `SRC-MTG-${nextReqSeq}`,
          quote: target.rawNotes.slice(0, 240),
          sentence: nr,
          startIndex: null,
          endIndex: null,
          sourceType: 'client_response',
          sourceLabel: `Meeting Notes (${target.id})`,
        },
        explanation: 'Confirmed by human review from client meeting notes.',
        whyItMatters: 'Added during client alignment meeting.',
        suggestedQuestion: null,
        relatedIds: [],
        priority: 'High',
        priorityProposedByAi: false,
        priorityBasis: 'Confirmed from meeting notes',
        completenessMissing: [],
        testabilityNote: null,
        feasibilityNote: null,
        atomicitySuggestion: null,
        isAiSuggestion: false,
      });
    }

    let nextQSeq = state.questions.length + 1;
    for (const pq of target.pendingQuestions) {
      state.questions.push({
        id: `CLQ-${String(nextQSeq++).padStart(3, '0')}`,
        question: pq,
        priority: 'Important',
        group: 'Project scope',
        linkedRequirementId: null,
        sourceReason: `Open question from Meeting (${target.id})`,
        answered: false,
        clientResponse: null,
        responseRecordedAt: null,
        isCustom: false,
      });
    }

    state.briefSections = buildDefaultBriefSections(state);
    const nextVersion = row.current_version + 1;
    const stateJson = JSON.stringify(state);

    const tx = db.transaction(() => {
      db.prepare("UPDATE meeting_notes SET status = 'applied' WHERE id = ?").run(target.id);
      db.prepare(
        'INSERT INTO brief_versions (id, project_id, version_number, label, summary, state_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(
        newId('ver'),
        row.id,
        nextVersion,
        `Meeting Notes Applied (${target.id})`,
        `Added ${target.newRequirements.length} requirement(s) and ${target.pendingQuestions.length} question(s) from meeting notes.`,
        stateJson,
        now
      );
      db.prepare('UPDATE projects SET state_json = ?, current_version = ?, updated_at = ? WHERE id = ?').run(
        stateJson,
        nextVersion,
        now,
        row.id
      );
      addActivityAndLedger(row.id, 'Meeting Notes Applied', `Applied extracted meeting notes to v${nextVersion}.`, {
        eventType: 'Client Answer',
        title: `Meeting Notes Applied (${target.id})`,
        detail: `${target.clientDecisions.join('; ') || target.newRequirements.join('; ')}`,
        sourceRef: target.id,
      });
    });
    tx();

    res.json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
  });

  // ---------------------------------------------------------------------------
  // FEATURES 12, 13, 14: HANDOFF PACKAGE, PROPOSAL GENERATOR & TIMELINE BUILDER
  // ---------------------------------------------------------------------------
  app.post(
    '/api/projects/:id/ai/proposal',
    requireAuth,
    rateLimit(15, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
      try {
        const proposal = await generateEditableProposal(state, { userId: req.user!.id, projectId: row.id });
        const nextState: ProjectState = { ...state, proposalDocument: proposal };
        const db = getDb();
        const now = new Date().toISOString();
        db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(nextState), now, row.id);
        db.prepare(
          'INSERT INTO project_proposals (id, project_id, proposal_json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET proposal_json = excluded.proposal_json, updated_at = excluded.updated_at'
        ).run(proposal.id, row.id, JSON.stringify(proposal), now);
        addActivityAndLedger(row.id, 'Client Proposal Generated', 'Generated editable client proposal grounded in project scope.');
        res.json({ proposal, project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Proposal generation failed.' });
      }
    }
  );

  app.patch('/api/projects/:id/proposal', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const proposal = req.body?.proposal as ClientProposalDraft | undefined;
    if (!proposal) {
      res.status(400).json({ error: 'Proposal payload is required.' });
      return;
    }
    const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
    const now = new Date().toISOString();
    const updatedProposal: ClientProposalDraft = { ...proposal, updatedAt: now };
    const nextState: ProjectState = { ...state, proposalDocument: updatedProposal };
    const db = getDb();
    db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(nextState), now, row.id);
    db.prepare(
      'INSERT INTO project_proposals (id, project_id, proposal_json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET proposal_json = excluded.proposal_json, updated_at = excluded.updated_at'
    ).run(updatedProposal.id || newId('prp'), row.id, JSON.stringify(updatedProposal), now);
    res.json({ proposal: updatedProposal, project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
  });

  app.post(
    '/api/projects/:id/ai/timeline',
    requireAuth,
    rateLimit(15, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
      if (!row) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
      try {
        const timeline = await generateTimelineRoadmap(state, { userId: req.user!.id, projectId: row.id });
        const nextState: ProjectState = { ...state, timelinePlan: timeline };
        const db = getDb();
        const now = new Date().toISOString();
        db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(nextState), now, row.id);
        db.prepare(
          'INSERT INTO project_timelines (id, project_id, timeline_json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET timeline_json = excluded.timeline_json, updated_at = excluded.updated_at'
        ).run(timeline.id, row.id, JSON.stringify(timeline), now);
        addActivityAndLedger(row.id, 'Timeline Roadmap Built', `Created ${timeline.phases.length}-phase project roadmap.`);
        res.json({ timeline, project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: 'Timeline generation failed.' });
      }
    }
  );

  app.patch('/api/projects/:id/timeline', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const timeline = req.body?.timeline as ProjectTimelinePlan | undefined;
    if (!timeline) {
      res.status(400).json({ error: 'Timeline payload is required.' });
      return;
    }
    const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
    const now = new Date().toISOString();
    const updatedTimeline: ProjectTimelinePlan = { ...timeline, updatedAt: now };
    const nextState: ProjectState = { ...state, timelinePlan: updatedTimeline };
    const db = getDb();
    db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(nextState), now, row.id);
    db.prepare(
      'INSERT INTO project_timelines (id, project_id, timeline_json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET timeline_json = excluded.timeline_json, updated_at = excluded.updated_at'
    ).run(updatedTimeline.id || newId('tml'), row.id, JSON.stringify(updatedTimeline), now);
    res.json({ timeline: updatedTimeline, project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
  });

  app.post('/api/projects/:id/ai/handoff', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = getOwnedProjectRow(String(req.params.id), req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const state = hydrateProjectState(JSON.parse(row.state_json) as Partial<ProjectState>);
    const handoff = buildDeveloperHandoffPackage(state, row.original_request);
    const nextState: ProjectState = { ...state, handoffPackage: handoff };
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare('UPDATE projects SET state_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(nextState), now, row.id);
    db.prepare(
      'INSERT INTO handoff_documents (id, project_id, handoff_json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET handoff_json = excluded.handoff_json, updated_at = excluded.updated_at'
    ).run(handoff.id, row.id, JSON.stringify(handoff), now);
    addActivityAndLedger(row.id, 'Developer Handoff Generated', `Generated developer handoff package (${handoff.confirmedRequirements.length} confirmed reqs).`);
    res.json({ handoff, project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
  });

  return app;
}
