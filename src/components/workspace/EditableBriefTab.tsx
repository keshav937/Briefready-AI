import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  FileText,
  Globe,
  Plus,
  Redo2,
  Save,
  Trash2,
  Undo2,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import type {
  BriefSection,
  DeliverableItem,
  FullProject,
  ProjectState,
} from '../../types/briefready';
import {
  buildBriefPlainText,
  exportBriefDocx,
  exportBriefMarkdown,
  exportBriefPdf,
  exportBriefTxt,
} from '../../utils/exportBrief';

interface EditableBriefTabProps {
  project: FullProject;
  onProjectChange: (project: FullProject) => void;
  onUpdateState: (nextState: ProjectState, activityMsg?: string, saveVersionLabel?: string) => Promise<void>;
}

export const EditableBriefTab: React.FC<EditableBriefTabProps> = ({
  project,
  onProjectChange,
  onUpdateState,
}) => {
  const [sections, setSections] = useState<BriefSection[]>(
    [...project.state.briefSections].sort((a, b) => a.order - b.order)
  );
  const [undoStack, setUndoStack] = useState<BriefSection[][]>([]);
  const [redoStack, setRedoStack] = useState<BriefSection[][]>([]);
  const [clientFriendlyMode, setClientFriendlyMode] = useState(false);
  const [activeView, setActiveView] = useState<'brief' | 'deliverables' | 'acceptance' | 'stories' | 'documents'>(
    'brief'
  );
  const [autosaveStatus, setAutosaveStatus] = useState<'saved' | 'unsaved' | 'saving'>('saved');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [targetLang, setTargetLang] = useState('Spanish');
  const [translating, setTranslating] = useState(false);
  const [docOutput, setDocOutput] = useState<{ title: string; content: string } | null>(null);
  const [docLoading, setDocLoading] = useState<string | null>(null);
  const [dodLoadingReqId, setDodLoadingReqId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newCriterionReqId, setNewCriterionReqId] = useState(project.state.requirements[0]?.id ?? 'GENERAL');
  const [newCriterionText, setNewCriterionText] = useState('');
  const [newCriterionMethod, setNewCriterionMethod] = useState('Manual browser/device walkthrough');

  const lastSavedJson = useRef(JSON.stringify(project.state.briefSections));
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const incoming = [...project.state.briefSections].sort((a, b) => a.order - b.order);
    const incomingStr = JSON.stringify(incoming);
    if (incomingStr !== lastSavedJson.current) {
      setSections(incoming);
      lastSavedJson.current = incomingStr;
      setAutosaveStatus('saved');
    }
  }, [project.state.briefSections]);

  // Debounced autosave
  useEffect(() => {
    const currentStr = JSON.stringify(sections);
    if (currentStr === lastSavedJson.current) return;
    setAutosaveStatus('unsaved');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      setAutosaveStatus('saving');
      try {
        await onUpdateState({ ...project.state, briefSections: sections });
        lastSavedJson.current = currentStr;
        setAutosaveStatus('saved');
      } catch {
        setAutosaveStatus('unsaved');
      }
    }, 1200);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [sections, project.state, onUpdateState]);

  const buildLiveProjectSnapshot = (): FullProject => ({
    ...project,
    state: {
      ...project.state,
      briefSections: sections,
    },
  });

  const flushPendingChangesIfNeeded = async (): Promise<FullProject> => {
    const currentStr = JSON.stringify(sections);
    if (currentStr !== lastSavedJson.current) {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      setAutosaveStatus('saving');
      await onUpdateState({ ...project.state, briefSections: sections });
      lastSavedJson.current = currentStr;
      setAutosaveStatus('saved');
    }
    return buildLiveProjectSnapshot();
  };

  const commitSections = (next: BriefSection[]) => {
    setUndoStack((u) => [...u.slice(-20), sections]);
    setRedoStack([]);
    setSections(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1]!;
    setRedoStack((r) => [...r, sections]);
    setUndoStack((u) => u.slice(0, -1));
    setSections(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1]!;
    setUndoStack((u) => [...u, sections]);
    setRedoStack((r) => r.slice(0, -1));
    setSections(next);
  };

  const handleManualSaveSnapshot = async () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setAutosaveStatus('saving');
    await onUpdateState(
      { ...project.state, briefSections: sections },
      'Saved manual brief version snapshot.',
      `Manual Edit (v${project.current_version + 1})`
    );
    lastSavedJson.current = JSON.stringify(sections);
    setAutosaveStatus('saved');
  };

  const handleAddSection = () => {
    const newSec: BriefSection = {
      id: `sec-custom-${Date.now()}`,
      key: `custom_${Date.now()}`,
      title: `${sections.length + 1}. Custom Section`,
      content: 'To be confirmed',
      order: sections.length + 1,
      isCustom: true,
      sourceTag: 'To be confirmed',
    };
    commitSections([...sections, newSec]);
  };

  const handleMoveSection = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= sections.length) return;
    const copy = [...sections];
    const [moved] = copy.splice(index, 1);
    if (!moved) return;
    copy.splice(target, 0, moved);
    commitSections(copy.map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const completedDeliverables = project.state.deliverables.filter((d) => d.status === 'Completed').length;
  const deliverablePct =
    project.state.deliverables.length > 0
      ? Math.round((completedDeliverables / project.state.deliverables.length) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
          {[
            { id: 'brief', label: 'Project Brief (20 Sections)' },
            { id: 'deliverables', label: `Deliverables (${project.state.deliverables.length})` },
            { id: 'acceptance', label: `Acceptance Criteria (${project.state.acceptanceCriteria.length})` },
            { id: 'stories', label: `User Stories (${project.state.userStories.length})` },
            { id: 'documents', label: 'Documents & Handover' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveView(tab.id as typeof activeView)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
                activeView === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 font-mono">
            {autosaveStatus === 'saving' ? 'Saving...' : autosaveStatus === 'unsaved' ? 'Unsaved edits' : 'Saved'}
          </span>

          <button
            type="button"
            onClick={async () => {
              const snap = await flushPendingChangesIfNeeded();
              exportBriefPdf(snap);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={async () => {
              const snap = await flushPendingChangesIfNeeded();
              await exportBriefDocx(snap);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            DOCX
          </button>
          <button
            type="button"
            onClick={async () => {
              const snap = await flushPendingChangesIfNeeded();
              exportBriefMarkdown(snap);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            MD
          </button>
          <button
            type="button"
            onClick={async () => {
              const snap = await flushPendingChangesIfNeeded();
              exportBriefTxt(snap);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            TXT
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      )}

      {/* VIEW 1: EDITABLE 20-SECTION BRIEF */}
      {activeView === 'brief' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg disabled:opacity-40"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Undo
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg disabled:opacity-40"
              >
                <Redo2 className="w-3.5 h-3.5" />
                Redo
              </button>
              <button
                type="button"
                onClick={() => setClientFriendlyMode((v) => !v)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-subtle whitespace-nowrap ${
                  clientFriendlyMode
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {clientFriendlyMode ? 'Client-Friendly View: ON' : 'Client-Friendly View'}
              </button>
              <button
                type="button"
                onClick={() => handleCopy('all-brief', buildBriefPlainText(buildLiveProjectSnapshot()))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                {copiedId === 'all-brief' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                Copy Entire Brief
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option>Spanish</option>
                <option>French</option>
                <option>German</option>
                <option>Portuguese</option>
                <option>Hindi</option>
                <option>Japanese</option>
                <option>English</option>
              </select>
              <button
                type="button"
                disabled={translating}
                onClick={async () => {
                  setTranslating(true);
                  setError(null);
                  try {
                    const res = await api.translateBrief(project.id, targetLang);
                    onProjectChange(res.project);
                  } catch (err) {
                    setError(err instanceof ApiError ? err.message : 'Translation failed.');
                  } finally {
                    setTranslating(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5" />
                {translating ? 'Translating...' : 'Translate Brief'}
              </button>

              <button
                type="button"
                onClick={handleManualSaveSnapshot}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                Save Version Snapshot
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {sections.map((sec, idx) => (
              <div key={sec.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {clientFriendlyMode ? (
                    <h3 className="font-display text-base font-semibold text-slate-900">{sec.title}</h3>
                  ) : (
                    <input
                      type="text"
                      value={sec.title}
                      onChange={(e) => {
                        const copy = sections.map((s) => (s.id === sec.id ? { ...s, title: e.target.value } : s));
                        commitSections(copy);
                      }}
                      className="font-display text-sm font-semibold text-slate-900 bg-transparent border-b border-transparent focus:border-blue-500 focus:outline-none flex-1 min-w-[200px]"
                    />
                  )}

                  <div className="flex items-center gap-1.5 text-xs">
                    <span
                      className={`font-medium mr-2 ${
                        sec.sourceTag === 'Confirmed'
                          ? 'text-emerald-700'
                          : sec.sourceTag === 'Mixed'
                            ? 'text-blue-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {sec.sourceTag}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(sec.id, `${sec.title}\n\n${sec.content}`)}
                      title="Copy section"
                      className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                    >
                      {copiedId === sec.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    {!clientFriendlyMode && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleMoveSection(idx, -1)}
                          disabled={idx === 0}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveSection(idx, 1)}
                          disabled={idx === sections.length - 1}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => commitSections(sections.filter((s) => s.id !== sec.id))}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {clientFriendlyMode ? (
                  <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">{sec.content}</p>
                ) : (
                  <>
                    <textarea
                      rows={Math.max(2, Math.min(8, sec.content.split('\n').length + 1))}
                      value={sec.content}
                      onChange={(e) => {
                        const copy = sections.map((s) =>
                          s.id === sec.id ? { ...s, content: e.target.value } : s
                        );
                        commitSections(copy);
                      }}
                      className="w-full p-3 text-sm text-slate-800 bg-slate-50/70 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                    <input
                      type="text"
                      value={sec.notes ?? ''}
                      onChange={(e) => {
                        const copy = sections.map((s) => (s.id === sec.id ? { ...s, notes: e.target.value } : s));
                        commitSections(copy);
                      }}
                      placeholder="Optional internal note for this section..."
                      className="w-full px-3 py-1.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg"
                    />
                  </>
                )}
              </div>
            ))}

            {!clientFriendlyMode && (
              <button
                type="button"
                onClick={handleAddSection}
                className="w-full py-3 border border-dashed border-slate-300 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:border-slate-400 inline-flex items-center justify-center gap-1.5 bg-white"
              >
                <Plus className="w-4 h-4" />
                Add Custom Brief Section
              </button>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: SMART DELIVERABLES CHECKLIST */}
      {activeView === 'deliverables' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Smart Deliverables Checklist (Confirmed Requirements Only)
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Every deliverable traces to a CONFIRMED requirement ID. Hypothetical or missing features are excluded.
              </p>
            </div>
            <div className="text-right">
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900">{deliverablePct}%</p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {completedDeliverables} / {project.state.deliverables.length} completed
              </p>
            </div>
          </div>

          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all"
              style={{ width: `${deliverablePct}%` }}
            />
          </div>

          {project.state.deliverables.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              No confirmed deliverables exist yet. Confirm requirements via AI analysis or client clarifications first.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {project.state.deliverables.map((d) => (
                <div key={d.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-800">{d.id}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{d.requirementId}</span>
                      <span aria-hidden="true">·</span>
                      <span>Priority: {d.priority}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900">{d.name}</p>
                    <p className="text-xs text-slate-600">{d.description}</p>
                    <p className="text-xs text-slate-500 italic">Source: &ldquo;{d.sourceReference}&rdquo;</p>
                    <input
                      type="text"
                      defaultValue={d.notes}
                      onBlur={async (e) => {
                        const val = e.target.value;
                        if (val === d.notes) return;
                        const next = project.state.deliverables.map((item) =>
                          item.id === d.id ? { ...item, notes: val } : item
                        );
                        await onUpdateState({ ...project.state, deliverables: next });
                      }}
                      placeholder="Add deliverable handover notes..."
                      className="w-full mt-1 px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={d.status}
                      onChange={async (e) => {
                        const next = project.state.deliverables.map((item) =>
                          item.id === d.id
                            ? { ...item, status: e.target.value as DeliverableItem['status'] }
                            : item
                        );
                        await onUpdateState({ ...project.state, deliverables: next }, `Deliverable ${d.id} -> ${e.target.value}`);
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="Pending">Pending</option>
                      <option value="In progress">In progress</option>
                      <option value="Completed">Completed</option>
                      <option value="Blocked">Blocked</option>
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = project.state.deliverables.map((item) =>
                          item.id === d.id ? { ...item, verifiedByUser: !item.verifiedByUser } : item
                        );
                        await onUpdateState({ ...project.state, deliverables: next });
                      }}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap ${
                        d.verifiedByUser
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {d.verifiedByUser ? 'Verified' : 'Verify Delivery'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: ACCEPTANCE CRITERIA */}
      {activeView === 'acceptance' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Acceptance Criteria (Drafts Require Human &amp; Client Approval)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              AI-generated draft criteria are never marked client-approved automatically.
            </p>
          </div>

          {project.state.acceptanceCriteria.length === 0 ? (
            <p className="text-sm text-slate-500">No acceptance criteria generated yet.</p>
          ) : (
            <div className="space-y-3">
              {project.state.acceptanceCriteria.map((ac) => (
                <div key={ac.id} className="p-4 border border-slate-200 rounded-xl space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-slate-800">
                      {ac.id} · {ac.requirementId}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = project.state.acceptanceCriteria.map((item) =>
                          item.id === ac.id ? { ...item, approvedByClient: !item.approvedByClient } : item
                        );
                        await onUpdateState(
                          { ...project.state, acceptanceCriteria: next },
                          `Acceptance criterion ${ac.id} approval updated`
                        );
                      }}
                      className={`px-3 py-1 text-xs font-medium rounded-lg border ${
                        ac.approvedByClient
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {ac.approvedByClient ? 'Client-Approved' : 'Draft — Click to Record Approval'}
                    </button>
                  </div>

                  <textarea
                    rows={2}
                    defaultValue={ac.criterion}
                    onBlur={async (e) => {
                      const val = e.target.value;
                      if (val === ac.criterion) return;
                      const next = project.state.acceptanceCriteria.map((item) =>
                        item.id === ac.id ? { ...item, criterion: val } : item
                      );
                      await onUpdateState({ ...project.state, acceptanceCriteria: next });
                    }}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <span className="font-semibold shrink-0">Verification method:</span>
                    <input
                      type="text"
                      defaultValue={ac.verificationMethod}
                      onBlur={async (e) => {
                        const val = e.target.value;
                        if (val === ac.verificationMethod) return;
                        const next = project.state.acceptanceCriteria.map((item) =>
                          item.id === ac.id ? { ...item, verificationMethod: val } : item
                        );
                        await onUpdateState({ ...project.state, acceptanceCriteria: next });
                      }}
                      className="flex-1 px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs"
                    />
                  </div>
                  {ac.unresolvedDetails.length > 0 && (
                    <p className="text-xs text-amber-700">
                      <strong>Unresolved details:</strong> {ac.unresolvedDetails.join('; ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Definition of Done Generator (Feature 19) */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Definition of Done Generator (Vague → Measurable Engineering Criteria)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Convert vague or high-level requirements into actionable Functionality, Usability, Responsiveness, Security, Performance, and Testing checklists.
                </p>
              </div>
            </div>

            {project.state.requirements.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {project.state.requirements.slice(0, 12).map((req) => (
                  <button
                    key={req.id}
                    type="button"
                    disabled={dodLoadingReqId !== null}
                    onClick={async () => {
                      setDodLoadingReqId(req.id);
                      setError(null);
                      try {
                        const res = await api.generateDefinitionOfDone(project.id, req.id);
                        onProjectChange(res.project);
                      } catch (err) {
                        setError(err instanceof ApiError ? err.message : 'Failed to generate Definition of Done.');
                      } finally {
                        setDodLoadingReqId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg text-slate-700 hover:border-blue-400 hover:text-blue-700 disabled:opacity-50"
                  >
                    <span className="font-mono">{req.id}</span>
                    <span>{dodLoadingReqId === req.id ? 'Generating DoD...' : `Generate DoD`}</span>
                  </button>
                ))}
              </div>
            )}

            {(project.state.definitionOfDoneSpecs ?? []).length > 0 && (
              <div className="space-y-3">
                {(project.state.definitionOfDoneSpecs ?? []).map((dod) => (
                  <div key={dod.id} className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-slate-900">
                          {dod.id} · {dod.requirementId}
                        </span>
                        <p className="text-slate-600 mt-0.5 italic">&ldquo;{dod.vagueStatement}&rdquo;</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const next = (project.state.definitionOfDoneSpecs ?? []).map((item) =>
                            item.id === dod.id ? { ...item, approved: !item.approved } : item
                          );
                          await onUpdateState(
                            { ...project.state, definitionOfDoneSpecs: next },
                            `Updated Definition of Done ${dod.id} approval`
                          );
                        }}
                        className={`px-3 py-1 rounded-lg border font-medium ${
                          dod.approved
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {dod.approved ? 'DoD Approved' : 'Draft — Click to Approve'}
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {(
                        [
                          { title: 'Functionality', items: dod.functionality },
                          { title: 'Usability', items: dod.usability },
                          { title: 'Responsiveness', items: dod.responsiveness },
                          { title: 'Security', items: dod.security },
                          { title: 'Performance', items: dod.performance },
                          { title: 'Testing', items: dod.testing },
                        ] as const
                      ).map((cat) => (
                        <div key={cat.title} className="p-2.5 bg-white border border-slate-200 rounded-lg">
                          <p className="font-semibold text-slate-900 mb-1">{cat.title}</p>
                          <ul className="list-disc pl-4 space-y-0.5 text-slate-600">
                            {cat.items.map((x, idx) => (
                              <li key={idx}>{x}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add Custom Acceptance Criterion */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newCriterionText.trim()) return;
              const nextAc = {
                id: `ACC-${String(project.state.acceptanceCriteria.length + 1).padStart(3, '0')}`,
                requirementId: newCriterionReqId || 'GENERAL',
                criterion: newCriterionText.trim(),
                verificationMethod: newCriterionMethod.trim() || 'Manual review',
                unresolvedDetails: [],
                assumptionsNeedingApproval: [],
                approvedByClient: false,
                isAiDraft: false,
              };
              await onUpdateState(
                { ...project.state, acceptanceCriteria: [...project.state.acceptanceCriteria, nextAc] },
                `Added acceptance criterion ${nextAc.id}`
              );
              setNewCriterionText('');
            }}
            className="pt-4 border-t border-slate-200 space-y-2.5 text-xs"
          >
            <p className="font-semibold text-slate-800">Add Acceptance Criterion</p>
            <div className="grid sm:grid-cols-3 gap-2">
              <select
                value={newCriterionReqId}
                onChange={(e) => setNewCriterionReqId(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="GENERAL">General Project Criterion</option>
                {project.state.requirements.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} — {r.title.slice(0, 35)}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newCriterionMethod}
                onChange={(e) => setNewCriterionMethod(e.target.value)}
                placeholder="Verification method"
                className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newCriterionText}
                onChange={(e) => setNewCriterionText(e.target.value)}
                placeholder="Enter verifiable acceptance criterion..."
                className="flex-1 px-3 py-2 border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-900 text-white font-medium rounded-lg hover:bg-slate-800 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Criterion
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VIEW 4: USER STORIES */}
      {activeView === 'stories' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">Structured User Stories</h2>
          {project.state.userStories.length === 0 ? (
            <p className="text-sm text-slate-500">No user stories generated yet.</p>
          ) : (
            <div className="space-y-3">
              {project.state.userStories.map((us) => (
                <div key={us.id} className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-sm space-y-1">
                  <p className="text-xs font-mono text-slate-500">
                    {us.id} · {us.requirementId}
                  </p>
                  <p className="text-slate-800">
                    <strong>As a</strong> {us.actor}, <strong>I want</strong> {us.want}, <strong>so that</strong>{' '}
                    {us.purpose}.
                  </p>
                  {us.sourceQuote && (
                    <p className="text-xs text-slate-500 italic">Source: &ldquo;{us.sourceQuote}&rdquo;</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 5: PRODUCTIVITY DOCUMENTS */}
      {activeView === 'documents' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Project Productivity Documents
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Generated strictly from verified project data, distinguishing confirmed scope from &ldquo;To be confirmed&rdquo; items.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {(['Kickoff Checklist', 'Handover Document', 'Client Proposal', 'Closure Report'] as const).map(
              (docType) => (
                <button
                  key={docType}
                  type="button"
                  disabled={docLoading !== null}
                  onClick={async () => {
                    setDocLoading(docType);
                    setError(null);
                    try {
                      const res = await api.generateDocument(project.id, docType);
                      setDocOutput({ title: res.docType, content: res.content });
                    } catch (err) {
                      setError(err instanceof ApiError ? err.message : 'Document generation failed.');
                    } finally {
                      setDocLoading(null);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5" />
                  {docLoading === docType ? 'Generating...' : `Generate ${docType}`}
                </button>
              )
            )}
          </div>

          {docOutput && (
            <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-slate-900">{docOutput.title}</h3>
                <button
                  type="button"
                  onClick={() => handleCopy('doc-out', docOutput.content)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Document
                </button>
              </div>
              <pre className="text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                {docOutput.content}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
