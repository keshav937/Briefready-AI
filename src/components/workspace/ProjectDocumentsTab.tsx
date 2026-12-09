import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Copy,
  Download,
  FileCheck2,
  FileSignature,
  RefreshCw,
  Save,
  Sparkles,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import type {
  ClientProposalDraft,
  FullProject,
  ProjectTimelinePlan,
} from '../../types/briefready';
import {
  buildHandoffMarkdown,
  exportHandoffDocx,
  exportHandoffMarkdown,
  exportHandoffPdf,
  exportHandoffTxt,
  exportProposalDocx,
  exportProposalMarkdown,
  exportProposalPdf,
  exportProposalTxt,
} from '../../utils/exportBrief';

interface ProjectDocumentsTabProps {
  project: FullProject;
  onProjectChange: (project: FullProject) => void;
  initialSubView?: 'timeline' | 'proposal' | 'handoff';
}

export const ProjectDocumentsTab: React.FC<ProjectDocumentsTabProps> = ({
  project,
  onProjectChange,
  initialSubView = 'handoff',
}) => {
  const [subView, setSubView] = useState<'timeline' | 'proposal' | 'handoff'>(initialSubView);
  const [loading, setLoading] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [proposalDraft, setProposalDraft] = useState<ClientProposalDraft | null>(
    project.state.proposalDocument ?? null
  );
  const [timelineDraft, setTimelineDraft] = useState<ProjectTimelinePlan | null>(
    project.state.timelinePlan ?? null
  );

  useEffect(() => {
    setProposalDraft(project.state.proposalDocument ?? null);
  }, [project.state.proposalDocument]);

  useEffect(() => {
    setTimelineDraft(project.state.timelinePlan ?? null);
  }, [project.state.timelinePlan]);

  const handoff = project.state.handoffPackage ?? null;

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setLoading(key);
    setError(null);
    setSavedNotice(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Operation failed.');
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
          {[
            { id: 'handoff', label: 'Developer Handoff', icon: FileCheck2 },
            { id: 'proposal', label: 'Client Proposal', icon: FileSignature },
            { id: 'timeline', label: 'Timeline Roadmap', icon: CalendarClock },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubView(t.id as typeof subView)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
                  subView === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              if (subView === 'handoff') {
                runAction('handoff', async () => {
                  const res = await api.generateHandoff(project.id);
                  onProjectChange(res.project);
                });
              } else if (subView === 'proposal') {
                runAction('proposal', async () => {
                  const res = await api.generateProposal(project.id);
                  onProjectChange(res.project);
                });
              } else {
                runAction('timeline', async () => {
                  const res = await api.generateTimeline(project.id);
                  onProjectChange(res.project);
                });
              }
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-red-300 rounded-lg font-medium"
          >
            <RefreshCw className="w-3 h-3" />
            Retry
          </button>
        </div>
      )}

      {savedNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {savedNotice}
        </div>
      )}

      {/* 1. ONE-CLICK DEVELOPER HANDOFF */}
      {subView === 'handoff' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                One-Click Developer Handoff Package
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Structured engineering handoff separating verified scope from missing or unconfirmed decisions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={loading !== null}
                onClick={() =>
                  runAction('handoff', async () => {
                    const res = await api.generateHandoff(project.id);
                    onProjectChange(res.project);
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {loading === 'handoff' ? 'Generating...' : handoff ? 'Regenerate Handoff' : 'Generate Developer Handoff'}
              </button>

              {handoff && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(buildHandoffMarkdown(project, handoff));
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => exportHandoffPdf(project, handoff)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => exportHandoffDocx(project, handoff)}
                    className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                  >
                    DOCX
                  </button>
                  <button
                    type="button"
                    onClick={() => exportHandoffMarkdown(project, handoff)}
                    className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                  >
                    MD
                  </button>
                  <button
                    type="button"
                    onClick={() => exportHandoffTxt(project, handoff)}
                    className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                  >
                    TXT
                  </button>
                </>
              )}
            </div>
          </div>

          {!handoff ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Click &ldquo;Generate Developer Handoff&rdquo; to build a verified engineering handoff specification.
            </p>
          ) : (
            <div className="space-y-4 text-xs">
              {handoff.unconfirmedWarnings.length > 0 && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-1.5">
                  <p className="font-semibold text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    Unconfirmed Items Requiring Client Sign-Off Before Build
                  </p>
                  <ul className="list-disc pl-4 text-amber-800 space-y-0.5">
                    {handoff.unconfirmedWarnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <p className="font-semibold text-slate-900 mb-1">Overview</p>
                <p className="text-slate-700 leading-relaxed">{handoff.overview}</p>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {[
                  { title: 'Confirmed Requirements', items: handoff.confirmedRequirements },
                  { title: 'Deliverables', items: handoff.deliverables },
                  { title: 'Scope Boundaries & Exclusions', items: handoff.scopeBoundaries },
                  { title: 'Technical Considerations', items: handoff.technicalConsiderations },
                  { title: 'Dependencies', items: handoff.dependencies },
                  { title: 'Acceptance Criteria', items: handoff.acceptanceCriteria },
                  { title: 'Missing Information', items: handoff.missingInformation },
                  { title: 'Unresolved Decisions', items: handoff.unresolvedDecisions },
                  { title: 'Recommended Next Steps', items: handoff.recommendedNextSteps },
                ].map((blk) => (
                  <div key={blk.title} className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                    <p className="font-semibold text-slate-900">{blk.title}</p>
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {blk.items.length > 0 ? blk.items.map((x, idx) => <li key={idx}>{x}</li>) : <li>None recorded</li>}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. AI PROPOSAL GENERATOR (EDITABLE + EXPORTABLE) */}
      {subView === 'proposal' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                AI Client Proposal Generator (Editable)
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Distinguishes confirmed scope from unverified assumptions and pending decisions. Never invents prices.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={loading !== null}
                onClick={() =>
                  runAction('proposal', async () => {
                    const res = await api.generateProposal(project.id);
                    onProjectChange(res.project);
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {loading === 'proposal' ? 'Generating Proposal...' : proposalDraft ? 'Regenerate Draft' : 'Generate Proposal'}
              </button>

              {proposalDraft && (
                <>
                  <button
                    type="button"
                    disabled={loading !== null}
                    onClick={() =>
                      runAction('save-proposal', async () => {
                        const res = await api.saveProposal(project.id, proposalDraft);
                        onProjectChange(res.project);
                        setSavedNotice('Client proposal saved to project record.');
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save Edits
                  </button>
                  <button
                    type="button"
                    onClick={() => exportProposalPdf(project, proposalDraft)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => exportProposalDocx(project, proposalDraft)}
                    className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                  >
                    DOCX
                  </button>
                  <button
                    type="button"
                    onClick={() => exportProposalMarkdown(project, proposalDraft)}
                    className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                  >
                    MD
                  </button>
                  <button
                    type="button"
                    onClick={() => exportProposalTxt(project, proposalDraft)}
                    className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                  >
                    TXT
                  </button>
                </>
              )}
            </div>
          </div>

          {!proposalDraft ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Click &ldquo;Generate Proposal&rdquo; to create an editable client-ready proposal draft.
            </p>
          ) : (
            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-800 mb-1">Project Understanding</label>
                <textarea
                  rows={3}
                  value={proposalDraft.understanding}
                  onChange={(e) => setProposalDraft({ ...proposalDraft, understanding: e.target.value })}
                  className="w-full p-3 border border-slate-300 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-800 mb-1">Proposed Confirmed Scope</label>
                <textarea
                  rows={3}
                  value={proposalDraft.proposedScope}
                  onChange={(e) => setProposalDraft({ ...proposalDraft, proposedScope: e.target.value })}
                  className="w-full p-3 border border-slate-300 rounded-xl text-sm"
                />
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                {(
                  [
                    { key: 'deliverables', label: 'Deliverables (one per line)' },
                    { key: 'suggestedMilestones', label: 'Suggested Milestones (one per line)' },
                    { key: 'clientResponsibilities', label: 'Client Responsibilities (one per line)' },
                    { key: 'exclusions', label: 'Explicit Exclusions (one per line)' },
                    { key: 'assumptions', label: 'Open Assumptions — Unconfirmed (one per line)' },
                    { key: 'pendingDecisions', label: 'Pending Decisions Required (one per line)' },
                  ] as const
                ).map((field) => (
                  <div key={field.key}>
                    <label className="block font-semibold text-slate-800 mb-1">{field.label}</label>
                    <textarea
                      rows={4}
                      value={(proposalDraft[field.key] as string[]).join('\n')}
                      onChange={(e) =>
                        setProposalDraft({
                          ...proposalDraft,
                          [field.key]: e.target.value.split('\n').filter((x) => x.trim().length > 0),
                        })
                      }
                      className="w-full p-2.5 border border-slate-300 rounded-xl text-xs"
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className="block font-semibold text-slate-800 mb-1">Approval Requirements</label>
                <textarea
                  rows={2}
                  value={proposalDraft.approvalRequirements}
                  onChange={(e) => setProposalDraft({ ...proposalDraft, approvalRequirements: e.target.value })}
                  className="w-full p-3 border border-slate-300 rounded-xl text-xs"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. AI PROJECT TIMELINE BUILDER (EDITABLE) */}
      {subView === 'timeline' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                AI Project Timeline &amp; Roadmap Builder (Editable)
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Phases, milestones, dependencies, and approval checkpoints. Unconfirmed durations are advisory only.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={loading !== null}
                onClick={() =>
                  runAction('timeline', async () => {
                    const res = await api.generateTimeline(project.id);
                    onProjectChange(res.project);
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {loading === 'timeline' ? 'Building Roadmap...' : timelineDraft ? 'Regenerate Roadmap' : 'Generate Timeline'}
              </button>
              {timelineDraft && (
                <button
                  type="button"
                  disabled={loading !== null}
                  onClick={() =>
                    runAction('save-timeline', async () => {
                      const res = await api.saveTimeline(project.id, timelineDraft);
                      onProjectChange(res.project);
                      setSavedNotice('Project timeline saved.');
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Timeline
                </button>
              )}
            </div>
          </div>

          {!timelineDraft ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Click &ldquo;Generate Timeline&rdquo; to build an editable phased roadmap.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                {timelineDraft.disclaimer}
              </div>
              <div className="space-y-4">
                {timelineDraft.phases.map((phase, idx) => (
                  <div key={phase.id} className="p-4 border border-slate-200 rounded-xl space-y-3 text-xs">
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Phase {idx + 1} Name</label>
                        <input
                          type="text"
                          value={phase.name}
                          onChange={(e) => {
                            const next = timelineDraft.phases.map((p) =>
                              p.id === phase.id ? { ...p, name: e.target.value } : p
                            );
                            setTimelineDraft({ ...timelineDraft, phases: next });
                          }}
                          className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">
                          Suggested Duration {phase.isUnconfirmedEstimate ? '(Unconfirmed Estimate)' : '(Confirmed)'}
                        </label>
                        <input
                          type="text"
                          value={phase.suggestedDuration}
                          onChange={(e) => {
                            const next = timelineDraft.phases.map((p) =>
                              p.id === phase.id ? { ...p, suggestedDuration: e.target.value } : p
                            );
                            setTimelineDraft({ ...timelineDraft, phases: next });
                          }}
                          className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Tasks (one per line)</label>
                        <textarea
                          rows={3}
                          value={phase.tasks.join('\n')}
                          onChange={(e) => {
                            const next = timelineDraft.phases.map((p) =>
                              p.id === phase.id ? { ...p, tasks: e.target.value.split('\n') } : p
                            );
                            setTimelineDraft({ ...timelineDraft, phases: next });
                          }}
                          className="w-full p-2 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Milestones (one per line)</label>
                        <textarea
                          rows={3}
                          value={phase.milestones.join('\n')}
                          onChange={(e) => {
                            const next = timelineDraft.phases.map((p) =>
                              p.id === phase.id ? { ...p, milestones: e.target.value.split('\n') } : p
                            );
                            setTimelineDraft({ ...timelineDraft, phases: next });
                          }}
                          className="w-full p-2 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Dependencies (one per line)</label>
                        <textarea
                          rows={3}
                          value={phase.dependencies.join('\n')}
                          onChange={(e) => {
                            const next = timelineDraft.phases.map((p) =>
                              p.id === phase.id ? { ...p, dependencies: e.target.value.split('\n') } : p
                            );
                            setTimelineDraft({ ...timelineDraft, phases: next });
                          }}
                          className="w-full p-2 border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Approval Checkpoint</label>
                      <input
                        type="text"
                        value={phase.approvalCheckpoint}
                        onChange={(e) => {
                          const next = timelineDraft.phases.map((p) =>
                            p.id === phase.id ? { ...p, approvalCheckpoint: e.target.value } : p
                          );
                          setTimelineDraft({ ...timelineDraft, phases: next });
                        }}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
