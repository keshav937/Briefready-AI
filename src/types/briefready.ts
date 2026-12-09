export const PROJECT_CATEGORIES = [
  'Website development',
  'Mobile application',
  'E-commerce',
  'SaaS platforms',
  'UI/UX design',
  'Software development',
  'AI/ML development',
  'Graphic design',
  'Digital marketing',
  'Content creation',
  'Consulting',
  'Business projects',
  'Other',
] as const;

export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];

export type ClassificationStatus = 'CONFIRMED' | 'UNCLEAR' | 'MISSING';

export type LifecycleStatus =
  | 'Proposed'
  | 'Extracted'
  | 'Needs clarification'
  | 'Clarified'
  | 'Approved'
  | 'Implemented'
  | 'Verified'
  | 'Rejected'
  | 'Superseded';

export type EvidenceStrength = 'Strong' | 'Weak' | 'None';

export type PriorityLevel = 'Critical' | 'High' | 'Medium' | 'Low';

export type ProjectStatus =
  | 'Draft'
  | 'Analyzed'
  | 'Awaiting Clarification'
  | 'Needs Clarification'
  | 'In Review'
  | 'Awaiting Approval'
  | 'Approved'
  | 'Ready to Start'
  | 'Archived';

export type ReadinessStatus = 'READY' | 'NEEDS CLARIFICATION' | 'NOT READY';

export type AnalysisStatus = 'idle' | 'pending' | 'completed' | 'failed' | 'unavailable';

export interface SourceReference {
  id: string;
  quote: string | null;
  sentence: string | null;
  startIndex: number | null;
  endIndex: number | null;
  sourceType: 'original_request' | 'client_response' | 'scope_change';
  sourceLabel: string;
}

export interface RequirementItem {
  id: string;
  title: string;
  description: string;
  domain:
    | 'Objective'
    | 'Audience'
    | 'Pages & Screens'
    | 'Functional'
    | 'Non-Functional'
    | 'Design'
    | 'Content'
    | 'Technical'
    | 'Deliverable'
    | 'Budget'
    | 'Timeline'
    | 'Responsibility'
    | 'Constraint'
    | 'Exclusion'
    | 'Integration'
    | 'Maintenance'
    | 'Acceptance';
  classification: ClassificationStatus;
  lifecycleStatus: LifecycleStatus;
  evidenceStrength: EvidenceStrength;
  confidence?: number;
  sourceRef: SourceReference;
  explanation: string;
  whyItMatters: string;
  suggestedQuestion: string | null;
  relatedIds: string[];
  priority: PriorityLevel;
  priorityProposedByAi: boolean;
  priorityBasis: string;
  completenessMissing: string[];
  testabilityNote: string | null;
  feasibilityNote: string | null;
  atomicitySuggestion: string | null;
  isAiSuggestion: boolean;
}

export interface AssumptionItem {
  id: string;
  category:
    | 'Explicitly Confirmed Fact'
    | 'Reasonable Interpretation'
    | 'Unverified Assumption'
    | 'Missing Decision';
  statement: string;
  originalText: string | null;
  whyAssumption: string;
  potentialImpact: string;
  suggestedQuestion: string;
  status: 'unverified' | 'confirmed' | 'rejected' | 'clarification_requested';
  resolutionNote?: string;
}

export interface ClientIntentGap {
  id: string;
  topic: string;
  literalPhrase: string;
  impliedExpectation: string;
  whyGapMatters: string;
  suggestedQuestion: string;
  addressed: boolean;
}

export interface AmbiguityItem {
  id: string;
  phrase: string;
  originalSentence: string;
  startIndex: number | null;
  endIndex: number | null;
  whyAmbiguous: string;
  possibleInterpretations: string[];
  decisionsNeeded: string[];
  suggestedQuestion: string;
  clarified: boolean;
  clarificationNote?: string;
}

export interface MissingDecisionItem {
  id: string;
  topic: string;
  category: string;
  description: string;
  whyItMatters: string;
  priority: PriorityLevel;
  suggestedQuestion: string;
  isPredictedGap: boolean;
  resolved: boolean;
  resolutionNote?: string;
}

export interface ContradictionItem {
  id: string;
  title: string;
  statementA: string;
  sourceQuoteA: string;
  statementB: string;
  sourceQuoteB: string;
  explanation: string;
  suggestedQuestion: string;
  resolved: boolean;
  resolutionDecision?: string;
}

export interface DuplicateCandidate {
  id: string;
  requirementIdA: string;
  requirementIdB: string;
  titleA: string;
  titleB: string;
  sourceQuoteA: string | null;
  sourceQuoteB: string | null;
  similarityExplanation: string;
  suggestedMergedTitle: string;
  suggestedMergedDescription: string;
  status: 'pending' | 'merged' | 'rejected';
}

export interface DependencyEdge {
  id: string;
  fromId: string;
  fromLabel: string;
  toId: string;
  toLabel: string;
  relationship: string;
  resolved: boolean;
}

export interface ScopeRiskItem {
  id: string;
  title: string;
  category:
    | 'Undefined Deliverables'
    | 'Unclear Responsibilities'
    | 'Revision Limits'
    | 'Unclear Deadlines'
    | 'Open-Ended Scope'
    | 'Missing Acceptance Criteria'
    | 'Unresolved Dependencies'
    | 'Contradictions'
    | 'Unspecified Exclusions'
    | 'Scope Expansion'
    | 'Expectation Mismatch';
  severity: PriorityLevel;
  supportingSource: string | null;
  explanation: string;
  potentialImpact: string;
  suggestedResolution: string;
  resolved: boolean;
  resolutionJustification?: string;
}

export interface ClarificationQuestion {
  id: string;
  question: string;
  priority: 'Critical' | 'Important' | 'Optional';
  group:
    | 'Project scope'
    | 'Design'
    | 'Functionality'
    | 'Content'
    | 'Budget'
    | 'Timeline'
    | 'Responsibilities'
    | 'Technical requirements'
    | 'Dependencies';
  linkedRequirementId: string | null;
  sourceReason: string;
  answered: boolean;
  clientResponse: string | null;
  responseRecordedAt: string | null;
  isCustom: boolean;
}

export interface ClientResponseProposal {
  id: string;
  questionId: string;
  rawResponse: string;
  extractedAnswer: string;
  resolvedSummary: string;
  unresolvedRemains: string;
  proposedUpdates: Array<{
    requirementId: string;
    proposedClassification: ClassificationStatus;
    proposedDescription: string;
    sourceQuote: string;
  }>;
  status: 'pending_review' | 'applied' | 'rejected';
  createdAt: string;
}

export interface DeliverableItem {
  id: string;
  name: string;
  description: string;
  requirementId: string;
  sourceReference: string;
  priority: PriorityLevel | 'Unestablished';
  status: 'Pending' | 'In progress' | 'Completed' | 'Blocked';
  notes: string;
  verifiedByUser: boolean;
}

export interface AcceptanceCriterion {
  id: string;
  requirementId: string;
  criterion: string;
  verificationMethod: string;
  unresolvedDetails: string[];
  assumptionsNeedingApproval: string[];
  approvedByClient: boolean;
  isAiDraft: boolean;
}

export interface DefinitionOfDoneSpec {
  id: string;
  requirementId: string;
  vagueStatement: string;
  functionality: string[];
  usability: string[];
  responsiveness: string[];
  security: string[];
  performance: string[];
  testing: string[];
  approved: boolean;
  createdAt: string;
}

export interface UserStoryItem {
  id: string;
  requirementId: string;
  actor: string;
  want: string;
  purpose: string;
  sourceQuote: string | null;
}

export interface BriefSection {
  id: string;
  key: string;
  title: string;
  content: string;
  order: number;
  isCustom?: boolean;
  notes?: string;
  sourceTag: 'Confirmed' | 'Mixed' | 'To be confirmed';
}

export interface ScopeChangeProposal {
  id: string;
  requestText: string;
  createdAt: string;
  newRequirements: string[];
  modifiedRequirements: string[];
  removedRequirements: string[];
  unchangedRequirements: string[];
  affectedDeliverables: string[];
  affectedAcceptanceCriteria: string[];
  newDependencies: string[];
  newQuestions: string[];
  potentialRisks: string[];
  status: 'pending_confirmation' | 'applied' | 'rejected';
}

export interface ChangeImpactReport {
  id: string;
  updatedRequestText: string;
  previousRequestSnapshot: string;
  summary: string;
  addedRequirements: string[];
  removedRequirements: string[];
  modifiedRequirements: string[];
  changedDeliverables: string[];
  changedDependencies: string[];
  newRisks: string[];
  affectedAcceptanceCriteria: string[];
  readinessBefore: number;
  readinessAfterEstimate: number;
  scopeRiskBefore: number;
  scopeRiskAfterEstimate: number;
  status: 'pending_review' | 'applied' | 'discarded';
  createdAt: string;
}

export interface AuditFinding {
  id: string;
  finding: string;
  severity: PriorityLevel;
  source: string;
  explanation: string;
  suggestedCorrection: string;
  resolved: boolean;
  resolutionNote?: string;
}

export interface AuditReport {
  id: string;
  runAt: string;
  summary: string;
  disclaimer: string;
  findings: AuditFinding[];
}

export interface TerminologyEntry {
  term: string;
  plainMeaning: string;
  projectContext: string;
}

export interface CustomIndustryRule {
  id: string;
  category: string;
  ruleName: string;
  checkDescription: string;
  enabled: boolean;
}

export interface DevilAdvocateFinding {
  id: string;
  perspective: 'Client Misunderstanding' | 'Freelancer Misunderstanding' | 'Incomplete Spec' | 'Missing Evidence' | 'Dispute Risk';
  finding: string;
  evidence: string;
  recommendedAction: string;
}

export interface ExpectationComparison {
  clientSaid: string;
  freelancerUnderstood: string;
  briefContains: string;
  mismatches: Array<{
    area: string;
    difference: string;
    suggestedQuestion: string;
  }>;
  disagreementRisks: Array<{
    area: string;
    evidence: string;
    suggestedQuestion: string;
  }>;
}

export interface WhatIfScenarioResult {
  id: string;
  scenarioName: string;
  hypotheticalNote: string;
  deliverableDifferences: string[];
  additionalFunctionality: string[];
  dependencies: string[];
  newQuestions: string[];
  scopeImplications: string[];
  potentialRisks: string[];
  estimatedImpact?: {
    scope: string;
    workload: string;
    timeline: string;
    dependencies: string;
    risk: string;
    readinessScoreDelta: number;
  };
  createdAt: string;
}

export type RiskRadarCategory =
  | 'Budget Risk'
  | 'Deadline Risk'
  | 'Scope Risk'
  | 'Technical Dependency Risk'
  | 'Missing Information Risk'
  | 'Approval Risk'
  | 'Resource Availability Risk';

export interface RiskRadarAxis {
  category: RiskRadarCategory;
  score: number; // 0-100 where 100 = highest risk
  severity: PriorityLevel;
  likelihood: 'High' | 'Medium' | 'Low';
  evidence: string;
  explanation: string;
  mitigation: string;
  status: 'Confirmed Risk' | 'Speculative Warning' | 'Mitigated';
}

export interface RiskRadarAssessment {
  overallRiskScore: number;
  overallLevel: 'Critical' | 'Elevated' | 'Moderate' | 'Low';
  axes: RiskRadarAxis[];
  evaluatedAt: string;
}

export interface BriefDnaProfile {
  dimensions: Array<{
    axis: 'Complexity' | 'Scope Breadth' | 'Clarity' | 'Risk Exposure' | 'Dependency Density' | 'Completeness';
    score: number; // 0-100
    detail: string;
  }>;
  signatureLabel: string;
  fingerprintHash: string;
}

export interface AgentPerspectiveOutput {
  agentRole:
    | 'Requirement Analyst'
    | 'Scope Analyst'
    | 'Risk Analyst'
    | 'Technical Analyst'
    | 'Client Communication Agent'
    | 'Quality Reviewer';
  summary: string;
  keyFindings: string[];
  recommendations: string[];
  confidence: number;
}

export interface MultiAgentReviewResult {
  id: string;
  runAt: string;
  modelUsed: string;
  providerUsed: string;
  coordinatorSummary: string;
  mergedPriorities: string[];
  conflictsResolved: string[];
  agentOutputs: AgentPerspectiveOutput[];
}

export interface CopilotMessage {
  id: string;
  project_id: string;
  role: 'user' | 'assistant';
  content: string;
  suggestedActions: string[];
  created_at: string;
}

export interface ClientSimTurn {
  id: string;
  role: 'freelancer' | 'client';
  message: string;
  focusTopic: string;
  createdAt: string;
}

export interface ClientSimReport {
  generatedAt: string;
  communicationClarityScore: number;
  strengths: string[];
  unansweredQuestions: string[];
  missingDecisionsFlagged: string[];
  recommendedNextQuestions: string[];
  meetingPrepSummary: string;
}

export interface ClientSimSession {
  id: string;
  focusTopic: string;
  turns: ClientSimTurn[];
  report: ClientSimReport | null;
  updatedAt: string;
}

export interface ProjectTimelinePhase {
  id: string;
  name: string;
  suggestedDuration: string;
  isUnconfirmedEstimate: boolean;
  tasks: string[];
  milestones: string[];
  dependencies: string[];
  approvalCheckpoint: string;
}

export interface ProjectTimelinePlan {
  id: string;
  disclaimer: string;
  phases: ProjectTimelinePhase[];
  updatedAt: string;
}

export interface ClientProposalDraft {
  id: string;
  understanding: string;
  proposedScope: string;
  deliverables: string[];
  suggestedMilestones: string[];
  clientResponsibilities: string[];
  exclusions: string[];
  assumptions: string[];
  pendingDecisions: string[];
  approvalRequirements: string;
  updatedAt: string;
}

export interface DeveloperHandoffPackage {
  id: string;
  generatedAt: string;
  overview: string;
  confirmedRequirements: string[];
  deliverables: string[];
  scopeBoundaries: string[];
  technicalConsiderations: string[];
  dependencies: string[];
  missingInformation: string[];
  unresolvedDecisions: string[];
  acceptanceCriteria: string[];
  recommendedNextSteps: string[];
  unconfirmedWarnings: string[];
}

export interface MeetingNotesExtraction {
  id: string;
  rawNotes: string;
  createdAt: string;
  newRequirements: string[];
  clientDecisions: string[];
  pendingQuestions: string[];
  scopeChanges: string[];
  actionItems: string[];
  deadlines: string[];
  dependencies: string[];
  status: 'pending_review' | 'applied' | 'discarded';
}

export interface ProjectMetadata {
  title: string;
  objective: string;
  description: string;
  category: ProjectCategory;
  targetAudience: string;
  pagesOrScreens: string[];
  platformsAndDevices: string[];
  userRoles: string[];
  integrations: string[];
  budget: string;
  deadline: string;
  timeline: string;
  clientResponsibilities: string[];
  freelancerResponsibilities: string[];
  constraints: string[];
  exclusions: string[];
  maintenanceAndSupport: string;
  detectedLanguage: string;
  writingStyle: string;
}

export interface FirewallLogEntry {
  id: string;
  rule: string;
  itemRef: string;
  actionTaken: string;
}

export interface ProjectState {
  metadata: ProjectMetadata;
  requirements: RequirementItem[];
  assumptions?: AssumptionItem[];
  intentGaps?: ClientIntentGap[];
  ambiguities: AmbiguityItem[];
  missingDecisions: MissingDecisionItem[];
  contradictions: ContradictionItem[];
  duplicates: DuplicateCandidate[];
  dependencies: DependencyEdge[];
  scopeRisks: ScopeRiskItem[];
  questions: ClarificationQuestion[];
  clientResponseProposals: ClientResponseProposal[];
  deliverables: DeliverableItem[];
  acceptanceCriteria: AcceptanceCriterion[];
  definitionOfDoneSpecs?: DefinitionOfDoneSpec[];
  userStories: UserStoryItem[];
  briefSections: BriefSection[];
  scopeChanges: ScopeChangeProposal[];
  changeImpactReports?: ChangeImpactReport[];
  whatIfScenarios: WhatIfScenarioResult[];
  devilAdvocate: DevilAdvocateFinding[];
  expectationComparison: ExpectationComparison | null;
  terminology: TerminologyEntry[];
  customRules: CustomIndustryRule[];
  firewallLogs: FirewallLogEntry[];
  lastAuditReport: AuditReport | null;
  multiAgentReview?: MultiAgentReviewResult | null;
  timelinePlan?: ProjectTimelinePlan | null;
  proposalDocument?: ClientProposalDraft | null;
  handoffPackage?: DeveloperHandoffPackage | null;
  meetingNotesHistory?: MeetingNotesExtraction[];
  clientSimSession?: ClientSimSession | null;
  analysisStatus?: AnalysisStatus;
  lastAnalysisError?: string | null;
  lastAnalysisProvider?: string | null;
  lastAnalysisModel?: string | null;
  lastAnalysisCachedAt?: string | null;
  lastAnalyzedAt: string | null;
  analysisVersion: number;
}

export interface ReadinessBlocker {
  id: string;
  area: string;
  reason: string;
  severity: 'Critical' | 'Important';
}

export type ReadinessScoreBand =
  | 'Incomplete'
  | 'Developing'
  | 'Needs Clarification'
  | 'Almost Ready'
  | 'Ready to Start';

export interface ReadinessScoreCategory {
  key:
    | 'objectiveClarity'
    | 'requirementsCompleteness'
    | 'deliverables'
    | 'scopeDefinition'
    | 'budgetClarity'
    | 'timelineClarity'
    | 'dependencies'
    | 'contentAssets'
    | 'approvalCriteria'
    | 'unresolvedDecisions';
  label: string;
  score: number; // 0-10 per category -> total 0-100
  maxScore: number;
  status: 'Strong' | 'Partial' | 'Missing';
  detail: string;
}

export interface ReadinessScoreResult {
  score: number; // 0-100
  band: ReadinessScoreBand;
  summary: string;
  categories: ReadinessScoreCategory[];
  missingInformation: string[];
  recommendations: string[];
}

export interface ReadinessScoreSnapshot {
  id: string;
  project_id: string;
  version_number: number;
  score: number;
  band: ReadinessScoreBand;
  summary: string;
  breakdown: ReadinessScoreCategory[];
  created_at: string;
}

export interface ReadinessAssessment {
  status: ReadinessStatus;
  checks: Array<{
    area: string;
    passed: boolean;
    detail: string;
  }>;
  blockers: ReadinessBlocker[];
  score?: ReadinessScoreResult;
}

export interface BriefVersionRecord {
  id: string;
  project_id: string;
  version_number: number;
  label: string;
  summary: string;
  state_json: string;
  created_at: string;
}

export interface ApprovalRecord {
  id: string;
  project_id: string;
  version_number: number;
  approving_party: string;
  role: string;
  notes: string;
  status: 'Approved' | 'Conditionally Approved' | 'Revoked';
  created_at: string;
}

export interface DecisionLedgerEntry {
  id: string;
  project_id: string;
  event_type:
    | 'Original Decision'
    | 'Client Answer'
    | 'Requirement Update'
    | 'Scope Change'
    | 'Approval Event'
    | 'Rejected Suggestion'
    | 'Risk Resolution'
    | 'Scope Freeze';
  title: string;
  detail: string;
  source_ref: string;
  created_at: string;
}

export interface ProjectActivityEntry {
  id: string;
  project_id: string;
  action: string;
  detail: string;
  created_at: string;
}

export interface DashboardActivityEntry extends ProjectActivityEntry {
  project_title: string;
}

export interface AiStatusSummary {
  primaryConfigured: boolean;
  primaryModel: string;
  fallbackGeminiConfigured: boolean;
  fallbackGeminiModel: string;
  externalFallbackConfigured: boolean;
  externalFallbackModel: string | null;
  recentUsageCount: number;
  recentErrorCount: number;
  lastError: { message: string; code: string; createdAt: string } | null;
}

export interface ProjectSummary {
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
  current_version: number;
  frozen_at: string | null;
  created_at: string;
  updated_at: string;
  readiness?: ReadinessAssessment;
  riskRadar?: RiskRadarAssessment;
  scopeRiskMeter?: number;
  briefDna?: BriefDnaProfile;
  metrics?: {
    confirmedCount: number;
    unclearCount: number;
    missingCount: number;
    unansweredCriticalQuestions: number;
    openRisksCount: number;
    contradictionsCount: number;
    assumptionsCount: number;
    pendingClientDecisions: number;
    analysisStatus: AnalysisStatus;
  };
}

export interface FullProject extends ProjectSummary {
  state: ProjectState;
  readiness: ReadinessAssessment;
  riskRadar: RiskRadarAssessment;
  scopeRiskMeter: number;
  briefDna: BriefDnaProfile;
  readinessHistory: ReadinessScoreSnapshot[];
  copilotMessages: CopilotMessage[];
  versions: BriefVersionRecord[];
  approvals: ApprovalRecord[];
  decisions: DecisionLedgerEntry[];
  activity: ProjectActivityEntry[];
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: string;
  company: string;
  email_verified: number;
  has_recovery_code: boolean;
  created_at: string;
}

export interface ProjectTemplate {
  id: string;
  user_id: string | null;
  name: string;
  category: ProjectCategory;
  description: string;
  sample_request: string;
  checklist_items: string[];
  is_system: number;
  created_at: string;
}

export const CATEGORY_CHECKLISTS: Record<string, string[]> = {
  'Website development': [
    'Number of pages and page hierarchy',
    'Page content and copywriting ownership',
    'User roles and access permissions',
    'Authentication requirements',
    'Admin / CMS functionality',
    'Mobile and tablet responsiveness breakpoints',
    'Design references or brand guidelines',
    'Payment functionality (if any)',
    'Hosting environment and deployment',
    'Domain setup and DNS ownership',
    'SEO metadata and redirects',
    'Browser support matrix',
    'Ongoing maintenance and support terms',
    'Revision policy and limits',
    'Final delivery format and source code handover',
    'Analytics and tracking tools',
    'Accessibility compliance level (e.g., WCAG)',
  ],
  'Mobile application': [
    'Target platforms (iOS, Android, cross-platform)',
    'Supported OS versions and device types',
    'User roles and authentication method',
    'Offline behavior and local data sync',
    'Push notifications and permissions',
    'App Store / Play Store publishing account ownership',
    'Backend API & database hosting',
    'Third-party SDKs and integrations',
    'Design system & interactive prototype expectations',
    'Analytics, crash reporting, and telemetry',
    'Maintenance, OS updates, and revision limits',
  ],
  'E-commerce': [
    'Product catalog size, variants, and SKUs',
    'Inventory management and stock sync',
    'Checkout flow and guest vs account checkout',
    'Payment gateways, currencies, and taxes',
    'Shipping zones, carriers, and rate rules',
    'Return, refund, and cancellation policies',
    'Order notifications and fulfillment workflow',
    'Promotions, coupons, and discounts',
    'Legal pages, privacy policy, and compliance',
    'Admin order management and reporting',
  ],
  'SaaS platforms': [
    'Multi-tenancy and organization workspaces',
    'Subscription billing, plans, and trials',
    'Role-based access control (RBAC)',
    'Authentication, SSO, and security standards',
    'Core workflows and data model boundaries',
    'API integrations and webhooks',
    'Onboarding and empty states',
    'Audit logs and compliance',
    'SLA, support tiers, and hosting infrastructure',
  ],
  'UI/UX design': [
    'Target user personas and user flows',
    'Deliverable format (Figma, prototypes, design system)',
    'Scope of screens and responsive variants',
    'Existing brand guidelines vs new visual identity',
    'Design review and revision rounds',
    'Developer handoff specifications',
    'Usability testing expectations',
    'Accessibility contrast and typography targets',
  ],
  'AI/ML development': [
    'Input data sources, formats, and licensing',
    'Expected outputs and evaluation criteria',
    'Model hosting, API costs, and rate limits',
    'Latency and throughput expectations',
    'Human-in-the-loop review requirements',
    'Privacy, PII handling, and data retention',
    'Fallback behavior when model confidence is low',
  ],
};

export const VAGUE_PHRASES_DICTIONARY: Array<{
  phrase: string;
  why: string;
  interpretations: string[];
  decisions: string[];
  question: string;
}> = [
  {
    phrase: 'modern',
    why: '"Modern" is subjective and can mean anything from minimalist Swiss typography to dark-mode motion-heavy interfaces.',
    interpretations: ['Minimalist clean layout with neutral surfaces', 'Interactive editorial showcase with custom animations', 'Component-driven SaaS interface'],
    decisions: ['Visual reference websites', 'Color palette & typography direction', 'Animation expectations'],
    question: 'Could you share 2–3 reference websites or designs that represent what "modern" looks like to you?',
  },
  {
    phrase: 'quickly',
    why: '"Quickly" or "ASAP" does not establish an actionable delivery date or milestone schedule.',
    interpretations: ['Within 1 week', 'Within 2–4 weeks', 'Phased MVP launch first'],
    decisions: ['Target launch date', 'Review turnaround commitments from client'],
    question: 'What exact calendar date do you need the project delivered, and are intermediate milestones needed?',
  },
  {
    phrase: 'asap',
    why: '"ASAP" lacks a concrete calendar deadline and creates unspoken urgency disputes.',
    interpretations: ['Immediate rush delivery within days', 'Standard timeline prioritized ahead of other work'],
    decisions: ['Exact deadline date', 'Rush fee or scope reduction if urgent'],
    question: 'What specific target date are you aiming for, and which features are essential if time is constrained?',
  },
  {
    phrase: 'simple',
    why: '"Simple" can describe visual minimalism, reduced feature count, or minimal user steps—each impacts scope differently.',
    interpretations: ['Few pages with static content', 'Clean UI hiding complex backend logic', 'Single core workflow without admin panel'],
    decisions: ['Exact feature list', 'Visual complexity expectations'],
    question: 'When you say "simple", do you mean minimal visual styling, a limited number of features, or both?',
  },
  {
    phrase: 'attractive',
    why: '"Attractive" is purely aesthetic and cannot be objectively verified without approved design references.',
    interpretations: ['Brand-aligned polished layout', 'Custom illustrations and photography', 'High-contrast editorial design'],
    decisions: ['Approved visual references', 'Brand assets and media sourcing'],
    question: 'What visual references or brand guidelines should we align on to define the look and feel?',
  },
  {
    phrase: 'professional',
    why: '"Professional" varies widely across industries (corporate, creative, technical) and does not specify design or copy standards.',
    interpretations: ['Corporate B2B styling', 'Polished copywriting and photography', 'Enterprise security & compliance readiness'],
    decisions: ['Brand tone and industry benchmarks', 'Who provides copywriting and imagery'],
    question: 'What industry examples best reflect the "professional" tone and presentation you want?',
  },
  {
    phrase: 'user-friendly',
    why: '"User-friendly" does not specify user personas, accessibility standards, or workflow steps.',
    interpretations: ['Guided onboarding for non-technical users', 'Keyboard shortcuts and dense views for power users', 'WCAG AA accessibility compliance'],
    decisions: ['Target audience technical proficiency', 'Accessibility requirements'],
    question: 'Who are the primary users, and are there specific usability or accessibility standards we must meet?',
  },
  {
    phrase: 'fast',
    why: '"Fast" is untestable without specifying target metrics (e.g., page load conditions, API response expectations, or device context).',
    interpretations: ['Fast initial page rendering on mobile networks', 'Instant search/filtering interactions', 'Rapid delivery timeline'],
    decisions: ['Whether "fast" refers to software performance or project timeline', 'Expected performance conditions'],
    question: 'Does "fast" refer to software load performance, delivery speed, or both—and what expectations should we agree on?',
  },
  {
    phrase: 'secure',
    why: '"Secure" can mean basic HTTPS/passwords or full compliance audits (SOC 2, HIPAA, GDPR, MFA).',
    interpretations: ['Standard authentication and HTTPS', 'Role-based permissions and audit logs', 'Regulatory compliance (GDPR/HIPAA/PCI)'],
    decisions: ['Required authentication methods', 'Data sensitivity and compliance requirements'],
    question: 'What specific security, privacy, or compliance standards does your project require?',
  },
  {
    phrase: 'advanced',
    why: '"Advanced" is open-ended and frequently causes disputes over which complex features are included.',
    interpretations: ['Custom analytics dashboards', 'Automated workflows and third-party APIs', 'AI or role-based automation'],
    decisions: ['Exact list of required capabilities', 'Out-of-scope advanced features'],
    question: 'Which specific capabilities do you expect under "advanced" functionality?',
  },
  {
    phrase: 'affordable',
    why: '"Affordable" does not state a budget range or pricing boundary.',
    interpretations: ['Small freelance budget', 'Phased MVP budget', 'Fixed-price package'],
    decisions: ['Approved budget range', 'Payment milestones'],
    question: 'What budget range have you allocated for this project so we can align the scope accordingly?',
  },
  {
    phrase: 'high quality',
    why: '"High quality" lacks measurable acceptance criteria or testing standards.',
    interpretations: ['Pixel-accurate UI implementation', 'Automated test coverage and QA sign-off', 'Cross-browser and mobile verification'],
    decisions: ['Acceptance testing criteria', 'Supported browsers and devices'],
    question: 'How will we objectively verify quality before sign-off (e.g., supported browsers, test criteria, review checklist)?',
  },
  {
    phrase: 'fully functional',
    why: '"Fully functional" implies complete end-to-end readiness without defining what every feature includes.',
    interpretations: ['Production-ready deployed application', 'Interactive clickable frontend with backend persistence', 'Admin + user flows complete'],
    decisions: ['Complete list of functional modules', 'Production deployment responsibilities'],
    question: 'Could you list every core workflow that must be working for the product to be considered complete?',
  },
  {
    phrase: 'responsive',
    why: '"Responsive" usually implies mobile/tablet/desktop support, but target screen sizes and mobile-specific layouts remain unspecified.',
    interpretations: ['Desktop and mobile web browser adaptation', 'Separate tablet layout adjustments', 'Touch-friendly mobile interactions'],
    decisions: ['Target devices and viewport breakpoints', 'Any desktop-only admin views'],
    question: 'Which specific devices and screen sizes (mobile, tablet, desktop) need dedicated layout verification?',
  },
  {
    phrase: 'complete',
    why: '"Complete" is unbounded and often hides assumptions about content, SEO, hosting, or post-launch support.',
    interpretations: ['Design + development only', 'Turnkey launch including copy, domain, hosting, and analytics'],
    decisions: ['Explicit inclusions and exclusions', 'Launch and handover responsibilities'],
    question: 'What exact deliverables (design, code, content, hosting setup, training) are included in a "complete" delivery?',
  },
  {
    phrase: 'easy to use',
    why: '"Easy to use" depends on the target audience and does not define concrete UX requirements.',
    interpretations: ['Minimal steps per workflow', 'Inline guidance and tooltips', 'Self-service admin editing'],
    decisions: ['Primary user tasks', 'Admin content editing expectations'],
    question: 'Which specific user or admin tasks should we prioritize making effortless?',
  },
];

export const SCOPE_CREEP_TRIGGERS: Array<{
  phrase: string;
  title: string;
  riskCategory: ScopeRiskItem['category'];
  severity: PriorityLevel;
  explanation: string;
  impact: string;
  resolution: string;
}> = [
  {
    phrase: 'unlimited revisions',
    title: 'Unlimited Revisions Clause',
    riskCategory: 'Revision Limits',
    severity: 'Critical',
    explanation: 'Open-ended revision phrasing removes boundaries on design and implementation iterations.',
    impact: 'Can extend project duration indefinitely without additional compensation.',
    resolution: 'Specify an exact number of included revision rounds (e.g., 2 rounds per milestone) and hourly/change-order rates beyond that.',
  },
  {
    phrase: 'everything included',
    title: 'Unbounded "Everything Included" Expectation',
    riskCategory: 'Open-Ended Scope',
    severity: 'Critical',
    explanation: '"Everything included" leaves deliverables, content, hosting, and post-launch tasks completely undefined.',
    impact: 'High risk of disputes over copywriting, stock assets, hosting fees, and extra features.',
    resolution: 'Replace with an itemized deliverables list and an explicit exclusions section.',
  },
  {
    phrase: 'any additional features',
    title: 'Open-Ended Additional Features Request',
    riskCategory: 'Scope Expansion',
    severity: 'High',
    explanation: 'Implies future unstated features should be added within the original agreement.',
    impact: 'Causes unpriced scope creep during development.',
    resolution: 'Establish a formal Scope Change Request process for any features added after brief approval.',
  },
  {
    phrase: 'complete support',
    title: 'Undefined Ongoing Support Commitment',
    riskCategory: 'Unclear Responsibilities',
    severity: 'High',
    explanation: '"Complete support" does not specify response SLAs, support duration, or whether feature updates are included.',
    impact: 'Creates indefinite unpaid maintenance obligations after launch.',
    resolution: 'Define exact post-launch bug-fix warranty period and separate ongoing retainer terms.',
  },
  {
    phrase: 'all integrations',
    title: 'Unspecified Third-Party Integrations',
    riskCategory: 'Unresolved Dependencies',
    severity: 'High',
    explanation: '"All integrations" does not name the external APIs, account credentials, or data sync directions.',
    impact: 'Each unmentioned integration can multiply engineering effort and introduce external blockers.',
    resolution: 'List every exact third-party integration by name and confirm API access ownership.',
  },
  {
    phrase: 'ongoing maintenance',
    title: 'Unspecified Ongoing Maintenance Terms',
    riskCategory: 'Unclear Responsibilities',
    severity: 'Medium',
    explanation: 'Maintenance is mentioned without defining duration, included hours, monitoring, or monthly fee.',
    impact: 'Ambiguity around who handles updates, backups, and security patches post-launch.',
    resolution: 'Clarify whether maintenance is a separate post-launch contract with defined hours and SLA.',
  },
];
