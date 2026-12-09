import React, { useMemo, useState } from 'react';
import { Bot, Check, Copy, FileText, Mail, MessageSquare, Plus, RefreshCw, Send, Sparkles, User, X } from 'lucide-react';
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

const SIM_TOPICS = [
  'Missing Details & Unclear Scope',
  'Budget & Timeline Expectations',
  'Design & Content Ownership',
  'Technical Integrations & Dependencies',
  'Acceptance & Approval Criteria',
];

export const ClarificationsTab: React.FC<ClarificationsTabProps> = ({
  project,
  onProjectChange,
  onUpdateState,
}) => {
  const { state } = project;
  const [mode, setMode] = useState<'questions' | 'simulator' | 'meeting-notes'>('questions');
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

  // Client Simulator state (Feature 7)
  const [simTopic, setSimTopic] = useState(SIM_TOPICS[0]!);
  const [simInput, setSimInput] = useState('');
  const [simBusy, setSimBusy] = useState(false);
  const [simReportBusy, setSimReportBusy] = useState(false);

  // Meeting-to-Brief Converter state (Feature 20)
  const [meetingNotesInput, setMeetingNotesInput] = useState('');
  const [extractingNotes, setExtractingNotes] = useState(false);
  const [applyingNotesId, setApplyingNotesId] = useState<string | null>(null);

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
      {/* Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-1">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setMode('questions')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
              mode === 'questions' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            Clarifications &amp; Client Emails ({state.questions.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('simulator')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
              mode === 'simulator' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            AI Client Conversation Simulator
          </button>
          <button
            type="button"
            onClick={() => setMode('meeting-notes')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
              mode === 'meeting-notes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Meeting-to-Brief Converter ({(state.meetingNotesHistory ?? []).length})
          </button>
        </div>
      </div>

      {mode === 'questions' && (
        <>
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
        </>
      )}

      {/* MODE 2: AI CLIENT CONVERSATION SIMULATOR (Feature 7) */}
      {mode === 'simulator' && (
        <div className="space-y-6">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
          )}

          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Client Discovery Rehearsal
                </h2>
                <p className="text-slate-500 mt-1">
                  Practice your client clarification call with an AI client persona grounded strictly in this project&apos;s request and open gaps.
                </p>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Focus Topic</label>
                <select
                  value={simTopic}
                  onChange={(e) => setSimTopic(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {SIM_TOPICS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={simReportBusy || !(state.clientSimSession?.turns.length)}
                  onClick={async () => {
                    setSimReportBusy(true);
                    setError(null);
                    try {
                      const res = await api.generateClientSimReport(project.id);
                      onProjectChange(res.project);
                    } catch (err) {
                      setError(err instanceof ApiError ? err.message : 'Failed to generate coaching report.');
                    } finally {
                      setSimReportBusy(false);
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-900 text-white font-medium rounded-xl hover:bg-slate-800 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {simReportBusy ? 'Evaluating Call...' : 'Generate Meeting Prep Report'}
                </button>
                <button
                  type="button"
                  disabled={simBusy}
                  onClick={async () => {
                    setSimBusy(true);
                    setError(null);
                    try {
                      const res = await api.sendClientSimTurn(project.id, {
                        focusTopic: simTopic,
                        message: 'Hi, thanks for meeting today. Could we start by clarifying the core priorities and any open assumptions?',
                        reset: true,
                      });
                      onProjectChange(res.project);
                    } catch (err) {
                      setError(err instanceof ApiError ? err.message : 'Failed to start simulation.');
                    } finally {
                      setSimBusy(false);
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-slate-300 text-slate-700 font-medium rounded-xl hover:bg-slate-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Start / Reset Rehearsal
                </button>
              </div>
            </div>

            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[460px] max-h-[68vh]">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Simulated Client Transcript ({state.clientSimSession?.turns.length ?? 0} turns)
                </h3>
                <span className="text-xs text-slate-500">{simTopic}</span>
              </div>
              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {!(state.clientSimSession?.turns.length) ? (
                  <p className="text-sm text-slate-500 text-center py-10">
                    Send a clarification question below or click &ldquo;Start / Reset Rehearsal&rdquo; to begin roleplaying with the simulated client.
                  </p>
                ) : (
                  state.clientSimSession.turns.map((turn) => (
                    <div
                      key={turn.id}
                      className={`flex gap-2.5 ${turn.role === 'freelancer' ? 'justify-end' : 'justify-start'}`}
                    >
                      {turn.role === 'client' && (
                        <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                          <Bot className="w-4 h-4" />
                        </div>
                      )}
                      <div
                        className={`max-w-[82%] rounded-xl p-3.5 text-xs leading-relaxed ${
                          turn.role === 'freelancer'
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-50 border border-slate-200 text-slate-800'
                        }`}
                      >
                        <p className="font-semibold mb-1">{turn.role === 'freelancer' ? 'You (Freelancer)' : 'Simulated Client'}</p>
                        <p className="whitespace-pre-wrap">{turn.message}</p>
                      </div>
                      {turn.role === 'freelancer' && (
                        <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                          <User className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!simInput.trim() || simBusy) return;
                  setSimBusy(true);
                  setError(null);
                  try {
                    const res = await api.sendClientSimTurn(project.id, {
                      focusTopic: simTopic,
                      message: simInput.trim(),
                    });
                    onProjectChange(res.project);
                    setSimInput('');
                  } catch (err) {
                    setError(err instanceof ApiError ? err.message : 'Simulation reply failed.');
                  } finally {
                    setSimBusy(false);
                  }
                }}
                className="p-4 border-t border-slate-200 flex gap-2"
              >
                <input
                  type="text"
                  value={simInput}
                  onChange={(e) => setSimInput(e.target.value)}
                  disabled={simBusy}
                  placeholder="Ask your simulated client a clarification question..."
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
                <button
                  type="submit"
                  disabled={simBusy || !simInput.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  {simBusy ? 'Replying...' : 'Send'}
                </button>
              </form>
            </div>
          </div>

          {state.clientSimSession?.report && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Meeting Preparation &amp; Coaching Feedback Report
                </h3>
                <span className="font-mono font-bold text-sm text-blue-700 tabular-nums">
                  Communication Clarity: {state.clientSimSession.report.communicationClarityScore}/100
                </span>
              </div>
              <p className="text-sm text-slate-700">{state.clientSimSession.report.meetingPrepSummary}</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <p className="font-semibold text-emerald-900 mb-1">Strengths</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {state.clientSimSession.report.strengths.map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                </div>
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl">
                  <p className="font-semibold text-amber-900 mb-1">Unanswered Questions</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {state.clientSimSession.report.unansweredQuestions.map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                </div>
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl">
                  <p className="font-semibold text-red-900 mb-1">Missing Decisions Flagged</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {state.clientSimSession.report.missingDecisionsFlagged.map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                </div>
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl">
                  <p className="font-semibold text-blue-900 mb-1">Recommended Next Questions</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {state.clientSimSession.report.recommendedNextQuestions.map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 3: AI MEETING-TO-BRIEF CONVERTER (Feature 20) */}
      {mode === 'meeting-notes' && (
        <div className="space-y-6">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                AI Meeting-to-Brief Converter
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Paste call notes, meeting transcripts, or stakeholder follow-ups. Extracted updates are staged for human review before changing your official brief.
              </p>
            </div>
            <textarea
              rows={6}
              value={meetingNotesInput}
              onChange={(e) => setMeetingNotesInput(e.target.value)}
              placeholder="Paste raw meeting notes or discovery transcript here..."
              className="w-full p-3.5 text-sm border border-slate-300 rounded-xl"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={extractingNotes || meetingNotesInput.trim().length < 5}
                onClick={async () => {
                  setExtractingNotes(true);
                  setError(null);
                  try {
                    const res = await api.extractMeetingNotes(project.id, meetingNotesInput);
                    onProjectChange(res.project);
                    setMeetingNotesInput('');
                  } catch (err) {
                    setError(err instanceof ApiError ? err.message : 'Meeting notes extraction failed.');
                  } finally {
                    setExtractingNotes(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {extractingNotes ? 'Extracting Updates...' : 'Extract Structured Updates'}
              </button>
            </div>
          </div>

          {(state.meetingNotesHistory ?? []).map((ext) => (
            <div key={ext.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <span className="font-mono font-semibold text-slate-900">{ext.id}</span>
                  <span className="text-slate-400"> · </span>
                  <span className="text-slate-500">{new Date(ext.createdAt).toLocaleString()}</span>
                </div>
                <span
                  className={`font-semibold capitalize ${
                    ext.status === 'applied'
                      ? 'text-emerald-700'
                      : ext.status === 'discarded'
                        ? 'text-slate-500'
                        : 'text-amber-700'
                  }`}
                >
                  {ext.status.replace('_', ' ')}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  { label: 'New Requirements', items: ext.newRequirements },
                  { label: 'Client Decisions', items: ext.clientDecisions },
                  { label: 'Pending Questions', items: ext.pendingQuestions },
                  { label: 'Scope Changes', items: ext.scopeChanges },
                  { label: 'Action Items', items: ext.actionItems },
                  { label: 'Deadlines & Dependencies', items: [...ext.deadlines, ...ext.dependencies] },
                ].map((col) => (
                  <div key={col.label} className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                    <p className="font-semibold text-slate-900 mb-1">{col.label}</p>
                    <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                      {col.items.length > 0 ? col.items.map((x, idx) => <li key={idx}>{x}</li>) : <li>None detected</li>}
                    </ul>
                  </div>
                ))}
              </div>

              {ext.status === 'pending_review' && (
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={applyingNotesId === ext.id}
                    onClick={async () => {
                      setApplyingNotesId(ext.id);
                      try {
                        const res = await api.applyMeetingNotes(project.id, { extractionId: ext.id, action: 'apply' });
                        onProjectChange(res.project);
                      } finally {
                        setApplyingNotesId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded-lg font-medium hover:bg-slate-800"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve &amp; Merge Into Brief
                  </button>
                  <button
                    type="button"
                    disabled={applyingNotesId === ext.id}
                    onClick={async () => {
                      setApplyingNotesId(ext.id);
                      try {
                        const res = await api.applyMeetingNotes(project.id, { extractionId: ext.id, action: 'discard' });
                        onProjectChange(res.project);
                      } finally {
                        setApplyingNotesId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg font-medium hover:bg-slate-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    Discard Draft
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
