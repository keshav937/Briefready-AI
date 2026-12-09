import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ProjectTemplate } from '../src/types/briefready.ts';

let dbInstance: Database.Database | null = null;

export function getDbPath(): string {
  const custom = process.env.BRIEFREADY_DB_PATH?.trim();
  if (custom) {
    if (custom === ':memory:') return ':memory:';
    const resolved = path.resolve(custom);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    return resolved;
  }
  const dataDir = path.resolve(process.cwd(), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  return path.join(dataDir, 'briefready.sqlite');
}

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;
  const dbPath = getDbPath();
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  initSchema(db);
  seedSystemTemplates(db);
  dbInstance = db;
  return db;
}

export function resetDbForTests(dbPath = ':memory:'): Database.Database {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  process.env.BRIEFREADY_DB_PATH = dbPath;
  return getDb();
}

function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'Freelancer',
      company TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      recovery_code_hash TEXT,
      email_verified INTEGER NOT NULL DEFAULT 0,
      verification_code TEXT,
      reset_token_hash TEXT,
      reset_expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Draft',
      is_archived INTEGER NOT NULL DEFAULT 0,
      language TEXT NOT NULL DEFAULT 'English',
      original_request TEXT NOT NULL,
      freelancer_interpretation TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      state_json TEXT NOT NULL,
      current_version INTEGER NOT NULL DEFAULT 1,
      frozen_at TEXT,
      frozen_state_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);

    CREATE TABLE IF NOT EXISTS analysis_runs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      model_name TEXT NOT NULL,
      input_snapshot TEXT NOT NULL,
      output_summary TEXT NOT NULL,
      firewall_interventions INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS brief_versions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      version_number INTEGER NOT NULL,
      label TEXT NOT NULL,
      summary TEXT NOT NULL,
      state_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS approval_records (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      version_number INTEGER NOT NULL,
      approving_party TEXT NOT NULL,
      role TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS decision_ledger (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      source_ref TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS project_activity (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS templates (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      sample_request TEXT NOT NULL,
      checklist_json TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      project_id TEXT,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      operation TEXT NOT NULL,
      status TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      error_code TEXT,
      error_message TEXT,
      cached INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      suggested_actions_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_ai_conv_project ON ai_conversations(project_id, created_at);

    CREATE TABLE IF NOT EXISTS readiness_history (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      version_number INTEGER NOT NULL,
      score INTEGER NOT NULL,
      band TEXT NOT NULL,
      summary TEXT NOT NULL,
      breakdown_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_readiness_project ON readiness_history(project_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS agent_analyses (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      model_name TEXT NOT NULL,
      provider TEXT NOT NULL,
      coordinator_summary TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS project_scenarios (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      scenario_type TEXT NOT NULL,
      scenario_text TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS project_proposals (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL UNIQUE,
      proposal_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS project_timelines (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL UNIQUE,
      timeline_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS handoff_documents (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL UNIQUE,
      handoff_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS meeting_notes (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      raw_notes TEXT NOT NULL,
      extraction_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_review',
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
  `);
}

function seedSystemTemplates(db: Database.Database): void {
  const existing = db.prepare('SELECT COUNT(*) as cnt FROM templates WHERE is_system = 1').get() as { cnt: number };
  if (existing.cnt > 0) return;

  const now = new Date().toISOString();
  const systemTemplates: Array<Omit<ProjectTemplate, 'created_at'>> = [
    {
      id: 'tpl-website-company',
      user_id: null,
      name: 'Company Marketing Website',
      category: 'Website development',
      description: 'Standard structure for multi-page corporate or agency websites with content ownership and launch checks.',
      sample_request:
        'Build a five-page company website with Home, About, Services, Portfolio and Contact pages. The client will provide the content. Delivery is required by 30 January 2027.',
      checklist_items: [
        'Exact page count and navigation hierarchy',
        'Copywriting and image asset responsibility',
        'Contact form destination and spam protection',
        'Hosting, domain DNS, and SSL setup',
        'Revision limit and post-launch support',
      ],
      is_system: 1,
    },
    {
      id: 'tpl-ecommerce-store',
      user_id: null,
      name: 'E-Commerce Storefront',
      category: 'E-commerce',
      description: 'Online store scope template covering catalog, checkout, payments, shipping, and return policy clarity.',
      sample_request:
        'Create an online store for my clothing brand with product filtering, cart, and online checkout.',
      checklist_items: [
        'Number of initial SKUs and product variants (size/color)',
        'Payment gateway selection and currency support',
        'Shipping zones, rates, and fulfillment notifications',
        'Tax rules and return/refund policies',
        'Inventory management ownership',
      ],
      is_system: 1,
    },
    {
      id: 'tpl-saas-mvp',
      user_id: null,
      name: 'SaaS Web Application MVP',
      category: 'SaaS platforms',
      description: 'Clarity template for multi-user SaaS platforms covering authentication, roles, billing, and data isolation.',
      sample_request:
        'We need a client portal web app where our team can upload invoices, clients can log in to view them, and admins manage user access.',
      checklist_items: [
        'User roles and permission matrix',
        'Authentication method (email/password, SSO, MFA)',
        'Subscription or payment billing requirements',
        'File storage limits and retention policy',
        'Hosting infrastructure and SLA expectations',
      ],
      is_system: 1,
    },
    {
      id: 'tpl-mobile-app',
      user_id: null,
      name: 'Cross-Platform Mobile App',
      category: 'Mobile application',
      description: 'Template for iOS and Android apps clarifying platforms, store accounts, offline sync, and push notifications.',
      sample_request:
        'Build a mobile app for fitness coaching where coaches assign workouts and clients log daily progress.',
      checklist_items: [
        'Target OS platforms (iOS, Android, or both)',
        'App Store and Play Store developer account ownership',
        'Push notification triggers and offline capability',
        'Backend API and media hosting ownership',
        'Testing devices and launch criteria',
      ],
      is_system: 1,
    },
    {
      id: 'tpl-uiux-design',
      user_id: null,
      name: 'UI/UX Design & Prototype',
      category: 'UI/UX design',
      description: 'Design engagement template defining screen counts, Figma deliverables, design system scope, and revision rounds.',
      sample_request:
        'Redesign our existing web dashboard in Figma to make onboarding clearer and improve mobile usability.',
      checklist_items: [
        'Exact list of screens and states to design',
        'Desktop and mobile breakpoint variants',
        'Included revision rounds per milestone',
        'Existing brand assets vs new visual direction',
        'Developer handoff format and component library',
      ],
      is_system: 1,
    },
  ];

  const insert = db.prepare(`
    INSERT INTO templates (id, user_id, name, category, description, sample_request, checklist_json, is_system, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const t of systemTemplates) {
      insert.run(
        t.id,
        t.user_id,
        t.name,
        t.category,
        t.description,
        t.sample_request,
        JSON.stringify(t.checklist_items),
        t.is_system,
        now
      );
    }
  });
  tx();
}

export function newId(prefix = 'id'): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}
