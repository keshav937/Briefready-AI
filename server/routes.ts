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
  analyzeScopeChange,
  generateClientCommunication,
  generateProjectDocument,
  mapClientClarificationResponse,
  runAiBriefAudit,
  runWhatIfSimulation,
  translateBriefSections,
} from './aiEngine.ts';
import { enforceAssumptionFirewall } from './assumptionFirewall.ts';
import { getDb, newId } from './db.ts';
import {
  buildAuditReport,
  buildDefaultBriefSections,
  computeScopeDrift,
  createEmptyProjectState,
  evaluateProjectReadiness,
  runDeterministicQualityAudit,
} from './readiness.ts';
import {
  PROJECT_CATEGORIES,
  type ApprovalRecord,
  type BriefVersionRecord,
  type DecisionLedgerEntry,
  type FullProject,
  type ProjectActivityEntry,
  type ProjectCategory,
  type ProjectState,
  type ProjectStatus,
  type ProjectSummary,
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

function hydrateFullProject(row: NonNullable<ReturnType<typeof getOwnedProjectRow>>): FullProject {
  const db = getDb();
  const state = JSON.parse(row.state_json) as ProjectState;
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

  const readiness = evaluateProjectReadiness(state, approvals, row.current_version);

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
    versions,
    approvals,
    decisions,
    activity,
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
    const key = process.env.GEMINI_API_KEY?.trim();
    res.json({
      status: 'ok',
      aiConfigured: Boolean(key && key !== 'MY_GEMINI_API_KEY'),
    });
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
      const state = JSON.parse(row.state_json) as ProjectState;
      const approvals = db
        .prepare('SELECT * FROM approval_records WHERE project_id = ?')
        .all(row.id) as ApprovalRecord[];
      const readiness = evaluateProjectReadiness(state, approvals, row.current_version);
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
        metrics: {
          confirmedCount: state.requirements.filter((r) => r.classification === 'CONFIRMED').length,
          unclearCount: state.requirements.filter((r) => r.classification === 'UNCLEAR').length,
          missingCount: state.requirements.filter((r) => r.classification === 'MISSING').length,
          unansweredCriticalQuestions: state.questions.filter((q) => !q.answered && q.priority === 'Critical').length,
          openRisksCount: state.scopeRisks.filter((r) => !r.resolved).length,
          contradictionsCount: state.contradictions.filter((c) => !c.resolved).length,
        },
      };
    });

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

    res.json({ projects: summaries, recentActivity });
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
      status: z.enum(['Draft', 'Awaiting Clarification', 'In Review', 'Approved', 'Archived']).optional(),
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
    res.json({ project: hydrateFullProject(updated) });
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
      });
      const parsed = schema.safeParse(req.body ?? {});
      const preferredCategory = parsed.success ? parsed.data.preferredCategory : undefined;
      const targetBriefLanguage = parsed.success ? parsed.data.targetBriefLanguage : 'Same as request';

      try {
        const currentState = JSON.parse(row.state_json) as ProjectState;
        const analyzedState = await analyzeClientRequest(
          row.original_request,
          preferredCategory ?? (row.category !== 'Other' ? row.category : undefined),
          targetBriefLanguage
        );

        // Preserve user custom rules or prior manual notes if re-analyzing
        analyzedState.customRules = currentState.customRules ?? [];
        analyzedState.analysisVersion = (currentState.analysisVersion ?? 0) + 1;

        const db = getDb();
        const now = new Date().toISOString();
        const nextVersion = row.current_version + 1;
        const nextStatus: ProjectStatus =
          analyzedState.questions.length > 0 ? 'Awaiting Clarification' : 'In Review';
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
            'gemini-4-hydrogen',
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
            `Analyzed request under "${analyzedState.metadata.category}". Firewall checks logged: ${analyzedState.firewallLogs.length}.`
          );
        });
        tx();

        res.json({ project: hydrateFullProject(getOwnedProjectRow(row.id, req.user!.id)!) });
      } catch (err: unknown) {
        if (err instanceof AiServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: err instanceof Error ? err.message : 'Analysis failed.' });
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
        const state = JSON.parse(row.state_json) as ProjectState;
        const content = await generateProjectDocument(parsed.data.docType, state);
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

  return app;
}
