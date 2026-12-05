import React, { useMemo, useState } from 'react';
import { Check, Copy, Mail, Plus, Send, Sparkles, X } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import type { ClarificationQuestion, FullProject, ProjectState } from '../../types/briefready';

interface ClarificationsTabProps {
  project: FullProject;
  onProjectChange: (project: FullProject) => void;
  onUpdateState: (nextState: ProjectState, activityMsg?: string) => Promise<void>;
}

const GROUPS: ClarificationQuestion['group'][] = [
  'Project scope',
  'Design',
  'Functionality',
  'Content',
  'Budget',
  'Timeline',
  'Responsibilities',
  'Technical requirements',
  'Dependencies',
];

export const ClarificationsTab: React.FC<ClarificationsTabProps> = ({
  project,
  onProjectChange,
  onUpdateState,
}) => {
  const { state } = project;
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | 'Critical' | 'Important' | 'Optional'>('ALL');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [showAnswered, setShowAnswered] = useState<'all' | 'unanswered' | 'answered'>('all');
  const [responseDrafts, setResponseDrafts] = useState<Record<string, string>>({});
  const [mappingQId, setMappingQId] = useState<string | null>(null);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [newQuestionText, setNewQuestionText] = useState('');
  const [newQuestionPriority, setNewQuestionPriority] = useState<ClarificationQuestion['priority']>('Important');
  const [newQuestionGroup, setNewQuestionGroup] = useState<ClarificationQuestion['group']>('Project scope');
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);

  // Communication Assistant state
  const [msgType, setMsgType] = useState('Initial clarification message');
  const [msgTone, setMsgTone] = useState<'Professional' | 'Friendly' | 'Formal' | 'Concise'>('Professional');
  const [generatedMsg, setGeneratedMsg] = useState('');
  const [generatingMsg, setGeneratingMsg] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredQuestions = useMemo(() => {
    return state.questions
      .filter((q) => (priorityFilter === 'ALL' ? true : q.priority === priorityFilter))
      .filter((q) => (groupFilter === 'ALL' ? true : q.group === groupFilter))
      .filter((q) => {
        if (showAnswered === 'unanswered') return !q.answered;
        if (showAnswered === 'answered') return q.answered;
        return true;
      });
  }, [state.questions, priorityFilter, groupFilter, showAnswered]);

  const totalCount = state.questions.length;
  const answeredCount = state.questions.filter((q) => q.answered).length;
  const progressPct = totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;

  const copyText = (label: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedLabel(label);
    setTimeout(() => setCopiedLabel(null), 1500);
  };

  const handleAddCustomQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestionText.trim()) return;
    const newQ: ClarificationQuestion = {
      id: `CLQ-${String(state.questions.length + 1).padStart(3, '0')}`,
      question: newQuestionText.trim(),
      priority: newQuestionPriority,
      group: newQuestionGroup,
      linkedRequirementId: null,
      sourceReason: 'Added manually by user',
      answered: false,
      clientResponse: null,
      responseRecordedAt: null,
      isCustom: true,
    };
    await onUpdateState(
      { ...state, questions: [...state.questions, newQ] },
      `Added custom clarification question ${newQ.id}`
    );
    setNewQuestionText('');
  };

  const handleMapResponse = async (questionId: string) => {
    const raw = responseDrafts[questionId]?.trim();
    if (!raw) return;
    setError(null);
    setMappingQId(questionId);
    try {
      const res = await api.mapClientResponse(project.id, { questionId, responseText: raw });
      onProjectChange(res.project);
      setResponseDrafts((prev) => ({ ...prev, [questionId]: '' }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to map client response.');
    } finally {
      setMappingQId(null);
    }
  };

  const handleDirectMarkAnswered = async (questionId: string) => {
    const raw = responseDrafts[questionId]?.trim() || 'Marked answered manually.';
    const now = new Date().toISOString();
    const nextQs = state.questions.map((q) =>
      q.id === questionId ? { ...q, answered: true, clientResponse: raw, responseRecordedAt: now } : q
    );
    await onUpdateState({ ...state, questions: nextQs }, `Recorded response for ${questionId}`);
    setResponseDrafts((prev) => ({ ...prev, [questionId]: '' }));
  };

  const pendingProposals = state.clientResponseProposals.filter((p) => p.status === 'pending_review');

  return (
    <div className="space-y-6">
      {/* Progress Tracker + Bulk Copy */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Client Clarification Center
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              {answeredCount} of {totalCount} questions answered ({progressPct}%)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                copyText(
                  'all',
                  state.questions.map((q, i) => `${i + 1}. [${q.priority}] (${q.group}) ${q.question}`).join('\n')
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedLabel === 'all' ? 'Copied All' : 'Copy All Questions'}
            </button>
            <button
              type="button"
              onClick={() =>
                copyText(
                  'critical',
                  state.questions
                    .filter((q) => q.priority === 'Critical')
                    .map((q, i) => `${i + 1}. (${q.group}) ${q.question}`)
                    .join('\n')
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedLabel === 'critical' ? 'Copied Critical' : 'Copy Critical Only'}
            </button>
            {groupFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() =>
                  copyText(
                    'group',
                    filteredQuestions.map((q, i) => `${i + 1}. ${q.question}`).join('\n')
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 rounded-lg whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedLabel === 'group' ? 'Copied Group' : `Copy ${groupFilter}`}
              </button>
            )}
          </div>
        </div>

        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
          <div className="h-full bg-blue-600 transition-all" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      )}

      {/* Pending Human Review Proposals */}
      {pendingProposals.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Client Response Updates Awaiting Your Review ({pendingProposals.length})
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Review what the client&apos;s answer resolves before updating official requirements and creating a new brief version.
            </p>
          </div>
          {pendingProposals.map((p) => (
            <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-900">Question: {p.questionId}</span>
                <span className="text-slate-500">Pending human review</span>
              </div>
              <p className="text-slate-700">
                <strong>Client Response:</strong> &ldquo;{p.rawResponse}&rdquo;
              </p>
              <p className="text-slate-700">
                <strong>Extracted Answer:</strong> {p.extractedAnswer}
              </p>
              <p className="text-emerald-700">
                <strong>Resolves:</strong> {p.resolvedSummary}
              </p>
              {p.unresolvedRemains && (
                <p className="text-amber-700">
                  <strong>Still Unresolved:</strong> {p.unresolvedRemains}
                </p>
              )}
              {p.proposedUpdates.length > 0 && (
                <div className="space-y-1.5 bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <p className="font-semibold text-slate-800">Proposed Requirement Updates:</p>
                  {p.proposedUpdates.map((u, idx) => (
                    <p key={idx} className="text-slate-700">
                      <span className="font-mono font-semibold">{u.requirementId}</span> → {u.proposedClassification}:{' '}
                      {u.proposedDescription}
                    </p>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={applyingId === p.id}
                  onClick={async () => {
                    setApplyingId(p.id);
                    try {
                      const res = await api.applyResponseProposal(project.id, { proposalId: p.id, action: 'apply' });
                      onProjectChange(res.project);
                    } finally {
                      setApplyingId(null);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded-lg font-medium hover:bg-slate-800"
                >
                  <Check className="w-3.5 h-3.5" />
                  Apply Update &amp; Save Version
                </button>
                <button
                  type="button"
                  disabled={applyingId === p.id}
                  onClick={async () => {
                    setApplyingId(p.id);
                    try {
                      const res = await api.applyResponseProposal(project.id, { proposalId: p.id, action: 'reject' });
                      onProjectChange(res.project);
                    } finally {
                      setApplyingId(null);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg font-medium hover:bg-slate-50"
                >
                  <X className="w-3.5 h-3.5" />
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Questions List */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2">
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as typeof priorityFilter)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="ALL">All Priorities</option>
              <option value="Critical">Critical</option>
              <option value="Important">Important</option>
              <option value="Optional">Optional</option>
            </select>

            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="ALL">All Topics</option>
              {GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              value={showAnswered}
              onChange={(e) => setShowAnswered(e.target.value as typeof showAnswered)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">All Questions</option>
              <option value="unanswered">Unanswered Only</option>
              <option value="answered">Answered Only</option>
            </select>
          </div>

          {filteredQuestions.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              No clarification questions match your current filters.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredQuestions.map((q) => (
                <div key={q.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-slate-500">
                      <span className="font-mono font-semibold text-slate-800">{q.id}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          q.priority === 'Critical'
                            ? 'text-red-700'
                            : q.priority === 'Important'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                        }`}
                      >
                        {q.priority}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{q.group}</span>
                      {q.linkedRequirementId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{q.linkedRequirementId}</span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(q.id, q.question)}
                      className="text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedLabel === q.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <input
                    type="text"
                    value={q.question}
                    onChange={async (e) => {
                      const nextQs = state.questions.map((item) =>
                        item.id === q.id ? { ...item, question: e.target.value } : item
                      );
                      await onUpdateState({ ...state, questions: nextQs });
                    }}
                    className="w-full text-sm font-medium text-slate-900 bg-transparent border-b border-transparent focus:border-blue-500 focus:outline-none py-0.5"
                  />
                  <p className="text-xs text-slate-500">{q.sourceReason}</p>

                  {q.answered && q.clientResponse ? (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 space-y-1">
                      <p className="font-semibold">Recorded Client Response:</p>
                      <p>{q.clientResponse}</p>
                    </div>
                  ) : (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <textarea
                        rows={2}
                        value={responseDrafts[q.id] ?? ''}
                        onChange={(e) => setResponseDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Paste or type the client's answer here..."
                        className="w-full p-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={mappingQId === q.id || !(responseDrafts[q.id]?.trim())}
                          onClick={() => handleMapResponse(q.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {mappingQId === q.id ? 'Mapping...' : 'Map Response with AI (Review First)'}
                        </button>
                        <button
                          type="button"
                          disabled={!(responseDrafts[q.id]?.trim())}
                          onClick={() => handleDirectMarkAnswered(q.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-40"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Mark Answered
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Add Custom Question */}
          <form onSubmit={handleAddCustomQuestion} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">Add Custom Clarification Question</h3>
            <input
              type="text"
              value={newQuestionText}
              onChange={(e) => setNewQuestionText(e.target.value)}
              placeholder="Write a custom question for the client..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
            />
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={newQuestionPriority}
                onChange={(e) => setNewQuestionPriority(e.target.value as ClarificationQuestion['priority'])}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              >
                <option value="Critical">Critical</option>
                <option value="Important">Important</option>
                <option value="Optional">Optional</option>
              </select>
              <select
                value={newQuestionGroup}
                onChange={(e) => setNewQuestionGroup(e.target.value as ClarificationQuestion['group'])}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              >
                {GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 ml-auto"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Question
              </button>
            </div>
          </form>
        </div>

        {/* Client Communication Assistant */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 lg:sticky lg:top-6">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-blue-600" />
            <h3 className="font-display text-sm font-semibold text-slate-900">Client Communication Assistant</h3>
          </div>
          <p className="text-xs text-slate-500">
            Draft editable clarification or approval messages based on verified project state. Messages are never sent automatically.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Message Type</label>
              <select
                value={msgType}
                onChange={(e) => setMsgType(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
              >
                <option>Initial clarification message</option>
                <option>Follow-up message</option>
                <option>Missing information request</option>
                <option>Scope change explanation</option>
                <option>Approval request</option>
                <option>Project kickoff message</option>
                <option>Pending decision reminder</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tone</label>
              <select
                value={msgTone}
                onChange={(e) => setMsgTone(e.target.value as typeof msgTone)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
              >
                <option>Professional</option>
                <option>Friendly</option>
                <option>Formal</option>
                <option>Concise</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            disabled={generatingMsg}
            onClick={async () => {
              setGeneratingMsg(true);
              setError(null);
              try {
                const res = await api.generateMessage(project.id, { messageType: msgType, tone: msgTone });
                setGeneratedMsg(res.message);
              } catch (err) {
                setError(err instanceof ApiError ? err.message : 'Failed to draft message.');
              } finally {
                setGeneratingMsg(false);
              }
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {generatingMsg ? 'Drafting Message...' : 'Draft Client Message'}
          </button>

          {generatedMsg && (
            <div className="space-y-2">
              <textarea
                rows={10}
                value={generatedMsg}
                onChange={(e) => setGeneratedMsg(e.target.value)}
                className="w-full p-3 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-xl leading-relaxed"
              />
              <button
                type="button"
                onClick={() => copyText('msg', generatedMsg)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedLabel === 'msg' ? 'Copied Message' : 'Copy Message'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
