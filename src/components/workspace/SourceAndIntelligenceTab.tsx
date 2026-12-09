import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  GitMerge,
  HelpCircle,
  Link2,
  Network,
  RefreshCw,
  Scissors,
  Sparkles,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import {
  CATEGORY_CHECKLISTS,
  type ClassificationStatus,
  type FullProject,
  type LifecycleStatus,
  type ProjectState,
  type RequirementItem,
} from '../../types/briefready';

interface SourceAndIntelligenceTabProps {
  project: FullProject;
  onProjectChange: (project: FullProject) => void;
  onUpdateState: (nextState: ProjectState, activityMsg?: string, saveVersionLabel?: string) => Promise<void>;
  onReanalyze: () => Promise<void>;
  reanalyzing: boolean;
}

type SubView =
  | 'requirements'
  | 'assumptions'
  | 'ambiguities'
  | 'missing'
  | 'conflicts'
  | 'dependencies'
  | 'multi-agent';

export const SourceAndIntelligenceTab: React.FC<SourceAndIntelligenceTabProps> = ({
  project,
  onProjectChange,
  onUpdateState,
  onReanalyze,
  reanalyzing,
}) => {
  const { state } = project;
  const [subView, setSubView] = useState<SubView>('requirements');
  const [multiAgentLoading, setMultiAgentLoading] = useState(false);
  const [multiAgentError, setMultiAgentError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | ClassificationStatus>('ALL');
  const [activeQuote, setActiveQuote] = useState<string | null>(null);
  const [selectedReqId, setSelectedReqId] = useState<string | null>(null);
  const [explainReqId, setExplainReqId] = useState<string | null>(null);
  const [explainTopic, setExplainTopic] = useState<'classification' | 'source' | 'question' | 'quality'>('classification');
  const [clarifyNoteDraft, setClarifyNoteDraft] = useState<Record<string, string>>({});

  const filteredReqs = useMemo(() => {
    return state.requirements.filter((r) => (statusFilter === 'ALL' ? true : r.classification === statusFilter));
  }, [state.requirements, statusFilter]);

  const confirmedCount = state.requirements.filter((r) => r.classification === 'CONFIRMED').length;
  const unclearCount = state.requirements.filter((r) => r.classification === 'UNCLEAR').length;
  const missingCount = state.requirements.filter((r) => r.classification === 'MISSING').length;

  // Render original request with active quote highlighting
  const renderedOriginalRequest = useMemo(() => {
    const text = project.original_request;
    if (!activeQuote || !activeQuote.trim()) {
      return <span>{text}</span>;
    }
    const idx = text.toLowerCase().indexOf(activeQuote.trim().toLowerCase());
    if (idx === -1) return <span>{text}</span>;
    const before = text.slice(0, idx);
    const matched = text.slice(idx, idx + activeQuote.trim().length);
    const after = text.slice(idx + activeQuote.trim().length);
    return (
      <>
        <span>{before}</span>
        <mark className="bg-blue-100 text-slate-950 px-1 py-0.5 rounded ring-2 ring-blue-500/40 font-medium">
          {matched}
        </mark>
        <span>{after}</span>
      </>
    );
  }, [project.original_request, activeQuote]);

  const handleLifecycleChange = async (reqId: string, nextLifecycle: LifecycleStatus) => {
    const nextReqs = state.requirements.map((r) =>
      r.id === reqId ? { ...r, lifecycleStatus: nextLifecycle } : r
    );
    await onUpdateState({ ...state, requirements: nextReqs }, `Updated ${reqId} lifecycle to ${nextLifecycle}`);
  };

  const handleSplitAtomic = async (req: RequirementItem) => {
    const parts = req.description
      .split(/\band\b|;/i)
      .map((s) => s.trim())
      .filter((s) => s.length > 5);
    const chunks = parts.length >= 2 ? parts : [`${req.title} — Part A`, `${req.title} — Part B`];
    const baseNum = state.requirements.length + 1;
    const newReqs: RequirementItem[] = chunks.map((chunk, idx) => ({
      ...req,
      id: `REQ-${String(baseNum + idx).padStart(3, '0')}`,
      title: chunk.slice(0, 70),
      description: chunk,
      atomicitySuggestion: null,
      relatedIds: [...req.relatedIds, req.id],
    }));

    const nextReqs = state.requirements
      .map((r) => (r.id === req.id ? { ...r, lifecycleStatus: 'Superseded' as LifecycleStatus, atomicitySuggestion: null } : r))
      .concat(newReqs);

    await onUpdateState(
      { ...state, requirements: nextReqs },
      `Split ${req.id} into ${newReqs.length} atomic requirements`,
      `Split ${req.id}`
    );
  };

  const handleMarkAmbiguityClarified = async (ambId: string) => {
    const note = clarifyNoteDraft[ambId]?.trim() || 'Clarified with client.';
    const nextAmb = state.ambiguities.map((a) =>
      a.id === ambId ? { ...a, clarified: true, clarificationNote: note } : a
    );
    await onUpdateState({ ...state, ambiguities: nextAmb }, `Marked ambiguity ${ambId} as clarified`);
  };

  const handleResolveDuplicate = async (dupId: string, action: 'merged' | 'rejected') => {
    const dup = state.duplicates.find((d) => d.id === dupId);
    if (!dup) return;

    let nextReqs = [...state.requirements];
    if (action === 'merged') {
      const reqA = nextReqs.find((r) => r.id === dup.requirementIdA);
      const reqB = nextReqs.find((r) => r.id === dup.requirementIdB);
      if (reqA && reqB) {
        const combinedQuotes = [reqA.sourceRef.quote, reqB.sourceRef.quote].filter(Boolean).join(' | ');
        nextReqs = nextReqs.map((r) => {
          if (r.id === reqA.id) {
            return {
              ...r,
              title: dup.suggestedMergedTitle,
              description: dup.suggestedMergedDescription,
              sourceRef: {
                ...r.sourceRef,
                quote: reqA.sourceRef.quote,
                sentence: combinedQuotes,
                sourceLabel: `${reqA.id} + ${reqB.id} Merged Sources`,
              },
              relatedIds: Array.from(new Set([...r.relatedIds, reqB.id])),
            };
          }
          if (r.id === reqB.id) {
            return { ...r, lifecycleStatus: 'Superseded' as LifecycleStatus };
          }
          return r;
        });
      }
    }

    const nextDups = state.duplicates.map((d) => (d.id === dupId ? { ...d, status: action } : d));
    await onUpdateState(
      { ...state, requirements: nextReqs, duplicates: nextDups },
      `${action === 'merged' ? 'Merged' : 'Rejected'} duplicate pair ${dupId}`,
      action === 'merged' ? `Merged duplicate ${dupId}` : undefined
    );
  };

  const handleResolveContradiction = async (ctrId: string) => {
    const note = clarifyNoteDraft[ctrId]?.trim();
    if (!note) return;
    const nextCtrs = state.contradictions.map((c) =>
      c.id === ctrId ? { ...c, resolved: true, resolutionDecision: note } : c
    );
    await onUpdateState({ ...state, contradictions: nextCtrs }, `Resolved contradiction ${ctrId}: ${note}`);
  };

  const handleResolveMissingDecision = async (misId: string) => {
    const note = clarifyNoteDraft[misId]?.trim();
    if (!note) return;
    const nextMissing = state.missingDecisions.map((m) =>
      m.id === misId ? { ...m, resolved: true, resolutionNote: note } : m
    );
    await onUpdateState({ ...state, missingDecisions: nextMissing }, `Resolved missing decision ${misId}: ${note}`);
  };

  const categoryChecklist = CATEGORY_CHECKLISTS[state.metadata.category] ?? [];

  const analysisStatus = state.analysisStatus ?? (state.lastAnalyzedAt ? 'completed' : 'idle');
  const isUnanalyzedEmpty = analysisStatus !== 'completed' && state.requirements.length === 0;
  const assumptionsList = state.assumptions ?? [];
  const intentGapsList = state.intentGaps ?? [];

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      {/* LEFT PANEL: Exact Original Request (Never Modified) */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden lg:sticky lg:top-6">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">Original Client Request</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Immutable verbatim source · {state.metadata.detectedLanguage} · {state.metadata.writingStyle}
            </p>
          </div>
          {activeQuote && (
            <button
              type="button"
              onClick={() => {
                setActiveQuote(null);
                setSelectedReqId(null);
              }}
              className="text-xs text-blue-600 hover:underline whitespace-nowrap shrink-0"
            >
              Clear highlight
            </button>
          )}
        </div>

        <div className="p-5 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap max-h-[60vh] overflow-y-auto bg-slate-50/50">
          {renderedOriginalRequest}
        </div>

        {/* Source-to-Requirement Quick Navigation */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-white">
          <p className="text-xs font-medium text-slate-700 mb-2">
            Traceable citations ({state.requirements.filter((r) => r.sourceRef.quote).length})
          </p>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
            {state.requirements
              .filter((r) => r.sourceRef.quote)
              .map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSubView('requirements');
                    setStatusFilter('ALL');
                    setSelectedReqId(r.id);
                    setActiveQuote(r.sourceRef.quote);
                  }}
                  className={`px-2 py-1 text-xs font-mono rounded-lg border transition-subtle ${
                    selectedReqId === r.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-blue-400'
                  }`}
                >
                  {r.id}
                </button>
              ))}
          </div>
        </div>
      </div>

      {/* RIGHT PANEL: Extracted Requirements & Intelligence Engines */}
      <div className="lg:col-span-7 space-y-5">
        {/* Zero-Requirements & AI Analysis Failure Banner */}
        {(analysisStatus !== 'completed' || state.lastAnalysisError) && (
          <div
            className={`rounded-xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
              analysisStatus === 'failed' || analysisStatus === 'unavailable'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="space-y-1">
              <p className="font-semibold">
                {analysisStatus === 'unavailable'
                  ? 'AI Analysis Temporarily Unavailable'
                  : analysisStatus === 'failed'
                    ? 'AI Analysis Failed'
                    : analysisStatus === 'pending'
                      ? 'AI Analysis In Progress'
                      : 'AI Analysis Pending'}
              </p>
              <p>
                {state.lastAnalysisError
                  ? `${state.lastAnalysisError}${state.lastAnalyzedAt ? ' Your previous verified project analysis has been preserved.' : ''}`
                  : 'Original client request has been saved. Run AI Analysis to extract verified requirements, gaps, and scope risks.'}
              </p>
            </div>
            <button
              type="button"
              disabled={reanalyzing}
              onClick={onReanalyze}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reanalyzing ? 'animate-spin' : ''}`} />
              {reanalyzing ? 'Analyzing...' : 'Retry AI Analysis'}
            </button>
          </div>
        )}

        {/* Sub-navigation & Re-analyze */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {[
              {
                id: 'requirements',
                label: isUnanalyzedEmpty ? 'Requirements (Pending)' : `Requirements (${state.requirements.length})`,
              },
              {
                id: 'assumptions',
                label: `Assumptions & Gaps (${assumptionsList.length + intentGapsList.length})`,
              },
              {
                id: 'ambiguities',
                label:
                  analysisStatus !== 'completed' && state.ambiguities.length === 0
                    ? 'Ambiguities (Pending)'
                    : `Ambiguities (${state.ambiguities.length})`,
              },
              {
                id: 'missing',
                label:
                  analysisStatus !== 'completed' && state.missingDecisions.length === 0
                    ? 'Missing (Pending)'
                    : `Missing (${state.missingDecisions.length})`,
              },
              {
                id: 'conflicts',
                label: `Conflicts & Dupes (${state.contradictions.length + state.duplicates.length})`,
              },
              { id: 'dependencies', label: 'Dependencies & Review' },
              { id: 'multi-agent', label: 'Multi-Agent Review' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubView(tab.id as SubView)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
                  subView === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={reanalyzing}
            onClick={onReanalyze}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-subtle whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {reanalyzing ? 'Analyzing...' : state.lastAnalyzedAt ? 'Re-analyze Request' : 'Run AI Analysis'}
          </button>
        </div>

        {/* Metadata Summary */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 grid sm:grid-cols-2 gap-4 text-xs">
          <div>
            <span className="text-slate-500">Objective:</span>{' '}
            <span className="font-medium text-slate-900">{state.metadata.objective}</span>
          </div>
          <div>
            <span className="text-slate-500">Target Audience:</span>{' '}
            <span className="font-medium text-slate-900">{state.metadata.targetAudience}</span>
          </div>
          <div>
            <span className="text-slate-500">Confirmed Budget:</span>{' '}
            <span className="font-medium text-slate-900">{state.metadata.budget}</span>
          </div>
          <div>
            <span className="text-slate-500">Confirmed Deadline:</span>{' '}
            <span className="font-medium text-slate-900">{state.metadata.deadline}</span>
          </div>
        </div>

        {/* SUBVIEW 1: REQUIREMENTS */}
        {subView === 'requirements' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { id: 'ALL', label: `All (${state.requirements.length})` },
                    { id: 'CONFIRMED', label: `Confirmed (${confirmedCount})` },
                    { id: 'UNCLEAR', label: `Unclear (${unclearCount})` },
                    { id: 'MISSING', label: `Missing (${missingCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
                      statusFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredReqs.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                {state.requirements.length === 0
                  ? 'No requirements extracted yet. Click "Run AI Analysis" to analyze the original client request.'
                  : 'No requirements match this classification filter.'}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredReqs.map((req) => (
                  <div
                    key={req.id}
                    className={`bg-white border rounded-xl p-5 transition-subtle ${
                      selectedReqId === req.id ? 'border-blue-500 ring-2 ring-blue-500/15' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
                          <span className="font-mono font-semibold text-slate-800">{req.id}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              req.classification === 'CONFIRMED'
                                ? 'text-emerald-700'
                                : req.classification === 'UNCLEAR'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {req.classification}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{req.domain}</span>
                          <span aria-hidden="true">·</span>
                          <span>Evidence: {req.evidenceStrength}</span>
                          {typeof req.confidence === 'number' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">Confidence: {req.confidence}%</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>
                            Priority: {req.priority} {req.priorityProposedByAi ? '(AI-proposed)' : '(Confirmed)'}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900">{req.title}</h3>
                        <p className="text-sm text-slate-600 mt-1">{req.description}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Lifecycle for ${req.id}`}
                          value={req.lifecycleStatus}
                          onChange={(e) => handleLifecycleChange(req.id, e.target.value as LifecycleStatus)}
                          className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                        >
                          {[
                            'Proposed',
                            'Extracted',
                            'Needs clarification',
                            'Clarified',
                            'Approved',
                            'Implemented',
                            'Verified',
                            'Rejected',
                            'Superseded',
                          ].map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Source Citation */}
                    {req.sourceRef.quote ? (
                      <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedReqId(req.id);
                            setActiveQuote(req.sourceRef.quote);
                          }}
                          className="text-left text-xs text-blue-700 hover:underline inline-flex items-center gap-1.5"
                        >
                          <Link2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Source ({req.sourceRef.sourceLabel}): &ldquo;{req.sourceRef.quote}&rdquo;
                          </span>
                        </button>
                      </div>
                    ) : (
                      <p className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
                        No supporting source quotation in original request (flagged as {req.classification}).
                      </p>
                    )}

                    {/* Actions & Intelligence Notes */}
                    <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          if (explainReqId === req.id) {
                            setExplainReqId(null);
                          } else {
                            setExplainReqId(req.id);
                            setExplainTopic('classification');
                          }
                        }}
                        className="inline-flex items-center gap-1 text-slate-700 hover:text-blue-600 font-medium"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        {explainReqId === req.id ? 'Hide AI Explanation' : 'Why is this classified this way?'}
                      </button>

                      {req.atomicitySuggestion && (
                        <button
                          type="button"
                          onClick={() => handleSplitAtomic(req)}
                          className="inline-flex items-center gap-1 text-violet-700 hover:underline font-medium"
                        >
                          <Scissors className="w-3.5 h-3.5" />
                          Split compound requirement
                        </button>
                      )}
                    </div>

                    {explainReqId === req.id && (
                      <div className="mt-3 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs text-slate-700">
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { id: 'classification', label: `Why ${req.classification}?` },
                              { id: 'source', label: 'Which sentence supports this?' },
                              { id: 'question', label: 'What question should I ask?' },
                              { id: 'quality', label: 'Testability, Completeness & Feasibility' },
                            ] as const
                          ).map((btn) => (
                            <button
                              key={btn.id}
                              type="button"
                              onClick={() => setExplainTopic(btn.id)}
                              className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-subtle ${
                                explainTopic === btn.id
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {btn.label}
                            </button>
                          ))}
                        </div>

                        {explainTopic === 'classification' && (
                          <div className="space-y-1.5">
                            <p>
                              <strong className="text-slate-900">Classification Rationale:</strong> {req.explanation}
                            </p>
                            <p>
                              <strong className="text-slate-900">Why It Matters:</strong> {req.whyItMatters}
                            </p>
                            <p>
                              <strong className="text-slate-900">Priority Basis ({req.priority}):</strong> {req.priorityBasis}
                            </p>
                          </div>
                        )}

                        {explainTopic === 'source' && (
                          <div className="space-y-1.5">
                            <p>
                              <strong className="text-slate-900">Source Type:</strong> {req.sourceRef.sourceLabel} (Evidence:{' '}
                              {req.evidenceStrength})
                            </p>
                            <p>
                              <strong className="text-slate-900">Supporting Quote:</strong>{' '}
                              {req.sourceRef.quote
                                ? `"${req.sourceRef.quote}"`
                                : 'No verbatim quote exists in the source text — flagged so unstated assumptions are never treated as confirmed facts.'}
                            </p>
                          </div>
                        )}

                        {explainTopic === 'question' && (
                          <div className="space-y-1.5">
                            <p>
                              <strong className="text-slate-900">Recommended Client Question:</strong>{' '}
                              {req.suggestedQuestion ||
                                'No follow-up question required unless scope details change.'}
                            </p>
                          </div>
                        )}

                        {explainTopic === 'quality' && (
                          <div className="space-y-1.5">
                            <p>
                              <strong className="text-slate-900">Completeness Check:</strong>{' '}
                              {req.completenessMissing.length > 0
                                ? req.completenessMissing.join(', ')
                                : 'Core details present.'}
                            </p>
                            <p>
                              <strong className="text-slate-900">Testability Check:</strong>{' '}
                              {req.testabilityNote || 'Measurable as stated.'}
                            </p>
                            <p>
                              <strong className="text-slate-900">Feasibility Note (Requires Verification):</strong>{' '}
                              {req.feasibilityNote || 'No external technical blockers flagged.'}
                            </p>
                            {req.atomicitySuggestion && (
                              <p>
                                <strong className="text-slate-900">Atomicity Note:</strong> {req.atomicitySuggestion}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SUBVIEW: ASSUMPTIONS & INTENT GAPS (Features 3 & 18) */}
        {subView === 'assumptions' && (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  AI Assumption Detector ({assumptionsList.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Distinguishes explicitly confirmed facts from reasonable interpretations, unverified assumptions, and missing decisions. Unverified assumptions never turn into confirmed requirements automatically.
                </p>
              </div>
              {assumptionsList.length === 0 ? (
                <p className="text-xs text-slate-500">No unverified assumptions flagged yet.</p>
              ) : (
                <div className="space-y-3">
                  {assumptionsList.map((a) => (
                    <div key={a.id} className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-slate-800">{a.id}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-amber-800">{a.category}</span>
                        </div>
                        <span className="font-mono capitalize text-slate-600">{a.status.replace('_', ' ')}</span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900">{a.statement}</p>
                      {a.originalText && (
                        <p className="text-slate-500 italic">Original phrasing: &ldquo;{a.originalText}&rdquo;</p>
                      )}
                      <p className="text-slate-700">
                        <strong>Why assumption:</strong> {a.whyAssumption}
                      </p>
                      <p className="text-slate-700">
                        <strong>Potential impact:</strong> {a.potentialImpact}
                      </p>
                      <p className="text-blue-700">
                        <strong>Question for client:</strong> {a.suggestedQuestion}
                      </p>
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200">
                        {(
                          [
                            { status: 'confirmed', label: 'Confirm Fact' },
                            { status: 'clarification_requested', label: 'Request Clarification' },
                            { status: 'rejected', label: 'Reject Assumption' },
                          ] as const
                        ).map((btn) => (
                          <button
                            key={btn.status}
                            type="button"
                            onClick={async () => {
                              const next = assumptionsList.map((item) =>
                                item.id === a.id ? { ...item, status: btn.status } : item
                              );
                              await onUpdateState(
                                { ...state, assumptions: next },
                                `Assumption ${a.id} marked ${btn.status}`
                              );
                            }}
                            className={`px-2.5 py-1 rounded-lg border font-medium ${
                              a.status === btn.status
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Client Intent Gap Detector ({intentGapsList.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Captures expectations the client implied without stating explicitly (SEO, CMS control, analytics, hosting, revisions).
                </p>
              </div>
              {intentGapsList.length === 0 ? (
                <p className="text-xs text-slate-500">No unspoken client intent gaps detected.</p>
              ) : (
                <div className="space-y-3">
                  {intentGapsList.map((g) => (
                    <div key={g.id} className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {g.id} · {g.topic}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            const next = intentGapsList.map((item) =>
                              item.id === g.id ? { ...item, addressed: !item.addressed } : item
                            );
                            await onUpdateState({ ...state, intentGaps: next });
                          }}
                          className={`px-2.5 py-1 rounded-lg border font-medium ${
                            g.addressed
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          {g.addressed ? 'Addressed' : 'Mark Addressed'}
                        </button>
                      </div>
                      <p className="text-slate-600">
                        <strong>Implied from:</strong> &ldquo;{g.literalPhrase}&rdquo;
                      </p>
                      <p className="text-slate-800">
                        <strong>Unspoken expectation:</strong> {g.impliedExpectation}
                      </p>
                      <p className="text-slate-600">{g.whyGapMatters}</p>
                      <p className="text-blue-700">
                        <strong>Ask client:</strong> {g.suggestedQuestion}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SUBVIEW 2: AMBIGUITY DETECTOR */}
        {subView === 'ambiguities' && (
          <div className="space-y-3">
            {state.ambiguities.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                No vague expressions detected yet.
              </div>
            ) : (
              state.ambiguities.map((amb) => (
                <div key={amb.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-800">{amb.id}</span>
                        <span aria-hidden="true">·</span>
                        <span className={amb.clarified ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                          {amb.clarified ? 'Clarified' : 'Ambiguous Phrase'}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 mt-1">
                        Vague term: &ldquo;{amb.phrase}&rdquo;
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveQuote(amb.phrase)}
                      className="text-xs text-blue-600 hover:underline whitespace-nowrap"
                    >
                      Highlight in request
                    </button>
                  </div>

                  <p className="text-xs text-slate-600">
                    <strong>Original sentence:</strong> &ldquo;{amb.originalSentence}&rdquo;
                  </p>
                  <p className="text-xs text-slate-700">{amb.whyAmbiguous}</p>

                  <div className="grid sm:grid-cols-2 gap-3 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    <div>
                      <p className="font-semibold text-slate-800 mb-1">Possible Interpretations (Not Auto-Selected):</p>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600">
                        {amb.possibleInterpretations.map((interp, idx) => (
                          <li key={idx}>{interp}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800 mb-1">Decisions Needed:</p>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600">
                        {amb.decisionsNeeded.map((dec, idx) => (
                          <li key={idx}>{dec}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700">
                    <strong>Suggested client question:</strong> {amb.suggestedQuestion}
                  </p>

                  {!amb.clarified ? (
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        value={clarifyNoteDraft[amb.id] ?? ''}
                        onChange={(e) => setClarifyNoteDraft((prev) => ({ ...prev, [amb.id]: e.target.value }))}
                        placeholder="Record client clarification note..."
                        className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => handleMarkAmbiguityClarified(amb.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Mark Clarified
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-emerald-700 font-medium">
                      Clarified: {amb.clarificationNote}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* SUBVIEW 3: MISSING INTELLIGENCE & CATEGORY CHECKLIST */}
        {subView === 'missing' && (
          <div className="space-y-5">
            <div className="space-y-3">
              {state.missingDecisions.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
                  No missing decision gaps extracted yet.
                </div>
              ) : (
                state.missingDecisions.map((m) => (
                  <div key={m.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-slate-500">
                        <span className="font-mono font-semibold text-slate-800">{m.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{m.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{m.isPredictedGap ? 'Predicted Gap (AI Advisory)' : 'Missing Decision'}</span>
                      </div>
                      <span className={`font-medium ${m.resolved ? 'text-emerald-700' : 'text-red-700'}`}>
                        {m.resolved ? 'Resolved' : m.priority}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">{m.topic}</h3>
                    <p className="text-xs text-slate-600">{m.description}</p>
                    <p className="text-xs text-slate-700">
                      <strong>Suggested question:</strong> {m.suggestedQuestion}
                    </p>
                    {!m.resolved ? (
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                        <input
                          type="text"
                          value={clarifyNoteDraft[m.id] ?? ''}
                          onChange={(e) => setClarifyNoteDraft((prev) => ({ ...prev, [m.id]: e.target.value }))}
                          placeholder="Record confirmed decision to resolve..."
                          className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => handleResolveMissingDecision(m.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Resolve
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs font-medium text-emerald-700">
                        Decision Recorded: {m.resolutionNote}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>

            {categoryChecklist.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h3 className="font-display text-sm font-semibold text-slate-900 mb-1">
                  {state.metadata.category} Checklist (Suggested Gaps, Not Confirmed Features)
                </h3>
                <p className="text-xs text-slate-500 mb-3">
                  Reference checklist of decisions commonly required for this project type.
                </p>
                <ul className="grid sm:grid-cols-2 gap-2 text-xs text-slate-700">
                  {categoryChecklist.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2 p-2 bg-slate-50 rounded-lg border border-slate-200">
                      <CheckCircle2 className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* SUBVIEW 4: CONTRADICTIONS & DUPLICATES */}
        {subView === 'conflicts' && (
          <div className="space-y-5">
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Detected Contradictions ({state.contradictions.length})
              </h3>
              {state.contradictions.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-6 text-xs text-slate-500">
                  No contradictory statements detected.
                </div>
              ) : (
                state.contradictions.map((c) => (
                  <div key={c.id} className="bg-white border border-red-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                        <AlertTriangle className="w-4 h-4" />
                        {c.id} · {c.title}
                      </span>
                      <span className="text-xs font-medium text-slate-600">
                        {c.resolved ? 'Resolved' : 'Unresolved'}
                      </span>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <p className="font-semibold text-slate-800">Statement A</p>
                        <p className="text-slate-700 mt-1">{c.statementA}</p>
                        <p className="text-slate-500 mt-1 italic">&ldquo;{c.sourceQuoteA}&rdquo;</p>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <p className="font-semibold text-slate-800">Statement B</p>
                        <p className="text-slate-700 mt-1">{c.statementB}</p>
                        <p className="text-slate-500 mt-1 italic">&ldquo;{c.sourceQuoteB}&rdquo;</p>
                      </div>
                    </div>
                    <p className="text-xs text-slate-700">{c.explanation}</p>
                    <p className="text-xs text-slate-700">
                      <strong>Clarification question:</strong> {c.suggestedQuestion}
                    </p>
                    {!c.resolved ? (
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                        <input
                          type="text"
                          value={clarifyNoteDraft[c.id] ?? ''}
                          onChange={(e) => setClarifyNoteDraft((prev) => ({ ...prev, [c.id]: e.target.value }))}
                          placeholder="Enter client-confirmed resolution..."
                          className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => handleResolveContradiction(c.id)}
                          className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
                        >
                          Record Resolution
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs font-medium text-emerald-700">Resolution: {c.resolutionDecision}</p>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Duplicate / Overlapping Requirements ({state.duplicates.length})
              </h3>
              {state.duplicates.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-6 text-xs text-slate-500">
                  No duplicate or overlapping requirements flagged.
                </div>
              ) : (
                state.duplicates.map((d) => (
                  <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-slate-800">
                        {d.id} · {d.requirementIdA} &amp; {d.requirementIdB}
                      </span>
                      <span className="font-medium capitalize text-slate-600">{d.status}</span>
                    </div>
                    <p className="text-xs text-slate-700">{d.similarityExplanation}</p>
                    <div className="grid sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <p className="font-semibold text-slate-900">{d.titleA}</p>
                        <p className="text-slate-500 mt-1 italic">&ldquo;{d.sourceQuoteA ?? 'No quote'}&rdquo;</p>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <p className="font-semibold text-slate-900">{d.titleB}</p>
                        <p className="text-slate-500 mt-1 italic">&ldquo;{d.sourceQuoteB ?? 'No quote'}&rdquo;</p>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600">
                      <strong>Suggested merge:</strong> {d.suggestedMergedTitle} — {d.suggestedMergedDescription}
                    </p>
                    {d.status === 'pending' && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleResolveDuplicate(d.id, 'merged')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                        >
                          <GitMerge className="w-3.5 h-3.5" />
                          Accept Merge (Preserve Both Sources)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveDuplicate(d.id, 'rejected')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
                        >
                          <X className="w-3.5 h-3.5" />
                          Keep Separate
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* SUBVIEW 5: DEPENDENCIES & DEVIL'S ADVOCATE */}
        {subView === 'dependencies' && (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Network className="w-4 h-4 text-blue-600" />
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Hidden Dependency Map ({state.dependencies.length})
                </h3>
              </div>
              {state.dependencies.length === 0 ? (
                <p className="text-xs text-slate-500">No inter-requirement dependencies flagged yet.</p>
              ) : (
                <div className="space-y-4">
                  {/* Lightweight SVG Dependency Flow Diagram */}
                  <div className="overflow-x-auto bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <svg
                      width="680"
                      height={Math.max(90, state.dependencies.length * 56 + 20)}
                      viewBox={`0 0 680 ${Math.max(90, state.dependencies.length * 56 + 20)}`}
                      className="w-full h-auto"
                    >
                      <defs>
                        <marker id="dep-arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                          <polygon points="0 0, 8 3, 0 6" fill="#2563EB" />
                        </marker>
                      </defs>
                      {state.dependencies.map((dep, idx) => {
                        const y = 32 + idx * 54;
                        return (
                          <g key={dep.id}>
                            <rect x="12" y={y - 16} width="230" height="32" rx="8" fill="#FFFFFF" stroke="#CBD5E1" />
                            <text x="24" y={y + 4} fontSize="11" fontWeight="600" fill="#0F172A">
                              {dep.fromLabel.slice(0, 30)}
                            </text>
                            <line
                              x1="242"
                              y1={y}
                              x2="426"
                              y2={y}
                              stroke={dep.resolved ? '#059669' : '#2563EB'}
                              strokeWidth="1.5"
                              markerEnd="url(#dep-arrow)"
                            />
                            <text x="334" y={y - 6} fontSize="10" textAnchor="middle" fill="#64748B">
                              {dep.relationship.slice(0, 24)}
                            </text>
                            <rect
                              x="434"
                              y={y - 16}
                              width="230"
                              height="32"
                              rx="8"
                              fill={dep.resolved ? '#ECFDF5' : '#EFF6FF'}
                              stroke={dep.resolved ? '#10B981' : '#93C5FD'}
                            />
                            <text x="446" y={y + 4} fontSize="11" fontWeight="600" fill="#1E3A8A">
                              {dep.toLabel.slice(0, 30)}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  <div className="space-y-3">
                    {state.dependencies.map((dep) => (
                      <div
                        key={dep.id}
                        className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg font-medium text-slate-900">
                            {dep.fromLabel}
                          </span>
                          <span className="text-slate-400 font-mono">→ {dep.relationship || 'depends on'} →</span>
                          <span className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg font-medium text-blue-700">
                            {dep.toLabel}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const next = state.dependencies.map((d) =>
                              d.id === dep.id ? { ...d, resolved: !d.resolved } : d
                            );
                            await onUpdateState({ ...state, dependencies: next });
                          }}
                          className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap ${
                            dep.resolved
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-white text-slate-700 border border-slate-300'
                          }`}
                        >
                          {dep.resolved ? 'Resolved' : 'Mark Resolved'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                AI Devil&apos;s Advocate Review ({state.devilAdvocate.length})
              </h3>
              {state.devilAdvocate.length === 0 ? (
                <p className="text-xs text-slate-500">Run AI Analysis to generate Devil&apos;s Advocate findings.</p>
              ) : (
                <div className="space-y-3">
                  {state.devilAdvocate.map((da) => (
                    <div key={da.id} className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1.5">
                      <p className="font-semibold text-slate-900">
                        {da.perspective}: {da.finding}
                      </p>
                      <p className="text-slate-600">
                        <strong>Evidence:</strong> {da.evidence}
                      </p>
                      <p className="text-blue-700">
                        <strong>Recommended Action:</strong> {da.recommendedAction}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SUBVIEW: MULTI-AGENT PROJECT REVIEW & BRIEF DNA (Features 11 & 17) */}
        {subView === 'multi-agent' && (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Bot className="w-4 h-4 text-blue-600" />
                    Multi-Agent Project Review (6 Specialist Agents + Coordinator)
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Orchestrates Requirement, Scope, Risk, Technical, Client Communication, and Quality Reviewer agents and synthesizes their findings.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={multiAgentLoading}
                  onClick={async () => {
                    setMultiAgentLoading(true);
                    setMultiAgentError(null);
                    try {
                      const res = await api.runMultiAgentReview(project.id);
                      onProjectChange(res.project);
                    } catch (err) {
                      setMultiAgentError(err instanceof ApiError ? err.message : 'Multi-Agent review failed.');
                    } finally {
                      setMultiAgentLoading(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {multiAgentLoading
                    ? 'Running 6-Agent Review...'
                    : state.multiAgentReview
                      ? 'Re-run Multi-Agent Review'
                      : 'Run Multi-Agent Review'}
                </button>
              </div>

              {multiAgentError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {multiAgentError}
                </div>
              )}

              {state.multiAgentReview && (
                <div className="space-y-4 text-xs">
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">Coordinator Synthesis</span>
                      <span className="font-mono text-slate-500">
                        {state.multiAgentReview.modelUsed} · {new Date(state.multiAgentReview.runAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-700 leading-relaxed">{state.multiAgentReview.coordinatorSummary}</p>
                    {state.multiAgentReview.mergedPriorities.length > 0 && (
                      <div>
                        <p className="font-semibold text-slate-800 mt-2 mb-1">Merged Top Priorities:</p>
                        <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                          {state.multiAgentReview.mergedPriorities.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    {state.multiAgentReview.agentOutputs.map((ag) => (
                      <div key={ag.agentRole} className="p-4 border border-slate-200 rounded-xl space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{ag.agentRole}</span>
                          <span className="font-mono text-slate-600 tabular-nums">{ag.confidence}% conf.</span>
                        </div>
                        <p className="text-slate-700">{ag.summary}</p>
                        {ag.keyFindings.length > 0 && (
                          <ul className="list-disc pl-4 space-y-0.5 text-slate-600">
                            {ag.keyFindings.map((f, idx) => (
                              <li key={idx}>{f}</li>
                            ))}
                          </ul>
                        )}
                        {ag.recommendations.length > 0 && (
                          <p className="text-blue-700">
                            <strong>Action:</strong> {ag.recommendations[0]}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Brief DNA Quick Summary */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-blue-600" />
                  Brief DNA Signature: {project.briefDna.signatureLabel}
                </span>
                <span className="font-mono text-slate-500">{project.briefDna.fingerprintHash}</span>
              </div>
              <div className="grid sm:grid-cols-3 gap-2">
                {project.briefDna.dimensions.map((d) => (
                  <div key={d.axis} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="flex justify-between font-semibold text-slate-800">
                      <span>{d.axis}</span>
                      <span className="font-mono tabular-nums">{d.score}/100</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
