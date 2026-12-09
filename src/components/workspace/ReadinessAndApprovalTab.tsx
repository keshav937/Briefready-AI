import React, { useState } from 'react';
import { CheckCircle2, Lock, RotateCcw, ShieldCheck, XCircle } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import type { FullProject, ProjectState } from '../../types/briefready';

interface ReadinessAndApprovalTabProps {
  project: FullProject;
  onProjectChange: (project: FullProject) => void;
}

export const ReadinessAndApprovalTab: React.FC<ReadinessAndApprovalTabProps> = ({
  project,
  onProjectChange,
}) => {
  const { readiness, state } = project;
  const [approvingParty, setApprovingParty] = useState('');
  const [role, setRole] = useState('Client Stakeholder');
  const [approvalStatus, setApprovalStatus] = useState<'Approved' | 'Conditionally Approved' | 'Revoked'>('Approved');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [compareVerIdA, setCompareVerIdA] = useState<string>(project.versions[0]?.id ?? '');
  const [compareVerIdB, setCompareVerIdB] = useState<string>(project.versions[1]?.id ?? '');

  const handleRecordApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!approvingParty.trim()) {
      setError('Enter the name of the approving person or client representative.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.recordApproval(project.id, {
        approvingParty,
        role,
        notes,
        status: approvalStatus,
      });
      onProjectChange(res.project);
      setApprovingParty('');
      setNotes('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to record approval.');
    } finally {
      setBusy(false);
    }
  };

  const verA = project.versions.find((v) => v.id === compareVerIdA);
  const verB = project.versions.find((v) => v.id === compareVerIdB);
  const parsedA = verA ? (JSON.parse(verA.state_json) as ProjectState) : null;
  const parsedB = verB ? (JSON.parse(verB.state_json) as ProjectState) : null;

  const scoreObj = readiness.score;
  const numericScore = scoreObj?.score ?? 0;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (numericScore / 100) * circumference;
  const scoreStrokeColor =
    numericScore >= 86
      ? '#059669'
      : numericScore >= 71
        ? '#2563EB'
        : numericScore >= 51
          ? '#D97706'
          : '#DC2626';

  return (
    <div className="space-y-6">
      {/* 1. AI PROJECT READINESS SCORE (0-100) & GATE */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-slate-200 pb-6">
          <div className="flex items-center gap-5">
            {/* Animated SVG Circular Gauge */}
            <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
              <svg className="w-32 h-32 -rotate-90" viewBox="0 0 124 124">
                <circle
                  cx="62"
                  cy="62"
                  r={radius}
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="10"
                />
                <circle
                  cx="62"
                  cy="62"
                  r={radius}
                  fill="none"
                  stroke={scoreStrokeColor}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {numericScore}
                </span>
                <span className="text-[10px] font-medium text-slate-500">/ 100</span>
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500">AI Project Readiness Score &amp; Gate</p>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2
                  className={`font-display text-2xl font-bold ${
                    readiness.status === 'READY'
                      ? 'text-emerald-700'
                      : readiness.status === 'NEEDS CLARIFICATION'
                        ? 'text-amber-700'
                        : 'text-red-700'
                  }`}
                >
                  {readiness.status}
                </h2>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="text-sm font-semibold text-slate-800">
                  Band: {scoreObj?.band ?? 'Incomplete'}
                </span>
              </div>
              {scoreObj?.summary && <p className="text-xs text-slate-600 max-w-xl">{scoreObj.summary}</p>}
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await api.freezeScope(project.id);
                onProjectChange(res.project);
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 whitespace-nowrap shrink-0 self-start md:self-center"
          >
            <Lock className="w-3.5 h-3.5" />
            {project.frozen_at ? `Re-Freeze Scope Snapshot (v${project.current_version})` : 'Freeze Scope Snapshot'}
          </button>
        </div>

        {/* 10-Category Breakdown */}
        {scoreObj && (
          <div className="space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              10-Category Readiness Breakdown
            </h3>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              {scoreObj.categories.map((cat) => {
                const pct = Math.round((cat.score / cat.maxScore) * 100);
                return (
                  <div key={cat.key} className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{cat.label}</span>
                      <span className="font-mono font-semibold text-slate-800 tabular-nums">
                        {cat.score}/{cat.maxScore} · {cat.status}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          cat.status === 'Strong'
                            ? 'bg-emerald-600'
                            : cat.status === 'Partial'
                              ? 'bg-amber-500'
                              : 'bg-red-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="text-slate-600">{cat.detail}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Missing Info & Recommendations */}
        {scoreObj && (scoreObj.missingInformation.length > 0 || scoreObj.recommendations.length > 0) && (
          <div className="grid md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
              <p className="font-semibold text-slate-900">Missing Information Identified</p>
              <ul className="list-disc pl-4 space-y-1 text-slate-700">
                {scoreObj.missingInformation.length > 0 ? (
                  scoreObj.missingInformation.map((m, idx) => <li key={idx}>{m}</li>)
                ) : (
                  <li>All critical baseline fields present.</li>
                )}
              </ul>
            </div>
            <div className="p-4 bg-blue-50/50 border border-blue-200 rounded-xl space-y-1.5">
              <p className="font-semibold text-blue-900">Actionable Steps to Reach Ready-to-Start</p>
              <ul className="list-disc pl-4 space-y-1 text-slate-700">
                {scoreObj.recommendations.length > 0 ? (
                  scoreObj.recommendations.map((rec, idx) => <li key={idx}>{rec}</li>)
                ) : (
                  <li>Project meets core readiness criteria.</li>
                )}
              </ul>
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {readiness.checks.map((chk) => (
            <div key={chk.area} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2.5">
              {chk.passed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-semibold text-slate-900">{chk.area}</p>
                <p className="text-slate-600 mt-0.5">{chk.detail}</p>
              </div>
            </div>
          ))}
        </div>

        {readiness.blockers.length > 0 && (
          <div className="p-4 bg-red-50/60 border border-red-200 rounded-xl space-y-2 text-xs">
            <p className="font-semibold text-red-900">Items Preventing &ldquo;READY&rdquo; Status:</p>
            <ul className="list-disc pl-4 space-y-1 text-red-800">
              {readiness.blockers.map((b) => (
                <li key={b.id}>
                  <strong>[{b.severity}] {b.area}:</strong> {b.reason}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Readiness History */}
        {project.readinessHistory.length > 0 && (
          <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
            <p className="font-semibold text-slate-900">Readiness Score Progression ({project.readinessHistory.length} snapshots)</p>
            <div className="flex flex-wrap gap-2">
              {project.readinessHistory.slice(0, 8).map((snap) => (
                <div key={snap.id} className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono">
                  v{snap.version_number}: <strong>{snap.score}/100</strong> ({snap.band})
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. REQUIREMENT TRACEABILITY MATRIX */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 overflow-x-auto space-y-3">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Requirement Traceability Matrix
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Bidirectional links: Original Statement → Requirement ID → Deliverable → Acceptance Criteria → Verification Status.
          </p>
        </div>
        {state.requirements.length === 0 ? (
          <p className="text-xs text-slate-500">No requirements tracked yet.</p>
        ) : (
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">ID</th>
                <th className="py-2 pr-3 font-medium">Requirement</th>
                <th className="py-2 pr-3 font-medium">Source Evidence</th>
                <th className="py-2 pr-3 font-medium">Linked Deliverable</th>
                <th className="py-2 pr-3 font-medium">Acceptance Criteria</th>
                <th className="py-2 font-medium">Lifecycle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.requirements.map((req) => {
                const deliv = state.deliverables.find((d) => d.requirementId === req.id);
                const ac = state.acceptanceCriteria.find((a) => a.requirementId === req.id);
                return (
                  <tr key={req.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-800 whitespace-nowrap">{req.id}</td>
                    <td className="py-2.5 pr-3 text-slate-900 font-medium">{req.title}</td>
                    <td className="py-2.5 pr-3 text-slate-600 max-w-xs truncate">
                      {req.sourceRef.quote ? `"${req.sourceRef.quote}"` : 'Missing / Uncited'}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700 font-mono">
                      {deliv ? `${deliv.id} (${deliv.status})` : '—'}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700 font-mono">
                      {ac ? `${ac.id} (${ac.approvedByClient ? 'Approved' : 'Draft'})` : '—'}
                    </td>
                    <td className="py-2.5 text-slate-700 whitespace-nowrap">{req.lifecycleStatus}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* 3. CLIENT APPROVAL SUMMARY */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">Client Approval Summary</h3>
          <p className="text-slate-500 mt-0.5">
            Consolidates agreed scope, unresolved items, boundaries, and responsibilities prior to sign-off.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <p className="font-semibold text-slate-900">
              Agreed Requirements ({state.requirements.filter((r) => r.classification === 'CONFIRMED').length})
            </p>
            <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
              {state.requirements.filter((r) => r.classification === 'CONFIRMED').slice(0, 6).map((r) => (
                <li key={r.id}>
                  <span className="font-mono">{r.id}</span> {r.title}
                </li>
              ))}
              {state.requirements.filter((r) => r.classification === 'CONFIRMED').length === 0 && <li>None confirmed yet</li>}
            </ul>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <p className="font-semibold text-slate-900">
              Unresolved Decisions ({state.missingDecisions.filter((m) => !m.resolved).length})
            </p>
            <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
              {state.missingDecisions.filter((m) => !m.resolved).slice(0, 6).map((m) => (
                <li key={m.id}>{m.topic}</li>
              ))}
              {state.missingDecisions.filter((m) => !m.resolved).length === 0 && <li>None remaining</li>}
            </ul>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <p className="font-semibold text-slate-900">Explicit Exclusions</p>
            <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
              {state.metadata.exclusions.length > 0
                ? state.metadata.exclusions.map((ex, i) => <li key={i}>{ex}</li>)
                : <li>To be confirmed</li>}
            </ul>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <p className="font-semibold text-slate-900">Client Responsibilities</p>
            <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
              {state.metadata.clientResponsibilities.length > 0
                ? state.metadata.clientResponsibilities.map((c, i) => <li key={i}>{c}</li>)
                : <li>To be confirmed</li>}
            </ul>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <p className="font-semibold text-slate-900">Freelancer Responsibilities</p>
            <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
              {state.metadata.freelancerResponsibilities.length > 0
                ? state.metadata.freelancerResponsibilities.map((f, i) => <li key={i}>{f}</li>)
                : <li>To be confirmed</li>}
            </ul>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <p className="font-semibold text-slate-900">Scope Changes &amp; Open Questions</p>
            <p className="text-slate-600">
              Applied changes: <span className="font-mono font-semibold">{state.scopeChanges.filter((c) => c.status === 'applied').length}</span>
            </p>
            <p className="text-slate-600">
              Outstanding questions: <span className="font-mono font-semibold">{state.questions.filter((q) => !q.answered).length}</span>
            </p>
            <p className="text-slate-600">
              Approved criteria: <span className="font-mono font-semibold">{state.acceptanceCriteria.filter((a) => a.approvedByClient).length}/{state.acceptanceCriteria.length}</span>
            </p>
          </div>
        </div>
      </div>

      {/* 4. CLIENT APPROVAL SUMMARY & RECORD APPROVAL */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h3 className="font-display text-base font-semibold text-slate-900">Record Client Approval Event</h3>
          </div>
          <p className="text-xs text-slate-500">
            Manually record when a client or stakeholder approves brief version v{project.current_version}. This stores an internal audit record (not a cryptographic legal e-signature).
          </p>

          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
          )}

          <form onSubmit={handleRecordApproval} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Approving Party Name</label>
                <input
                  type="text"
                  required
                  value={approvingParty}
                  onChange={(e) => setApprovingParty(e.target.value)}
                  placeholder="Jane Doe"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Role</label>
                <input
                  type="text"
                  required
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Approval Status</label>
              <select
                value={approvalStatus}
                onChange={(e) => setApprovalStatus(e.target.value as typeof approvalStatus)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                <option value="Approved">Approved</option>
                <option value="Conditionally Approved">Conditionally Approved</option>
                <option value="Revoked">Revoked</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Approval Reference / Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Confirmed via email reply on Dec 5, 2026"
                className="w-full p-2.5 border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-emerald-600 text-white font-medium rounded-xl hover:bg-emerald-700 disabled:opacity-50"
            >
              Record Approval for v{project.current_version}
            </button>
          </form>

          {project.approvals.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
              <p className="font-semibold text-slate-800">Recorded Approvals</p>
              {project.approvals.map((a) => (
                <div key={a.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="font-semibold text-slate-900">
                    v{a.version_number} · {a.status} — {a.approving_party} ({a.role})
                  </p>
                  <p className="text-slate-500 font-mono">{new Date(a.created_at).toLocaleString()}</p>
                  {a.notes && <p className="text-slate-600 mt-1">{a.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 4. VERSION HISTORY & EVOLUTION COMPARISON */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Version History &amp; Evolution Comparison ({project.versions.length})
          </h3>

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {project.versions.map((ver) => (
              <div
                key={ver.id}
                className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">
                    v{ver.version_number} · {ver.label}
                  </p>
                  <p className="text-slate-600 truncate">{ver.summary}</p>
                  <p className="text-slate-400 font-mono">{new Date(ver.created_at).toLocaleString()}</p>
                </div>
                {ver.version_number !== project.current_version && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await api.restoreVersion(project.id, ver.id);
                      onProjectChange(res.project);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-100 shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore
                  </button>
                )}
              </div>
            ))}
          </div>

          {project.versions.length >= 2 && (
            <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
              <p className="font-semibold text-slate-800">Compare Two Versions</p>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={compareVerIdA}
                  onChange={(e) => setCompareVerIdA(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                >
                  {project.versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.version_number} — {v.label}
                    </option>
                  ))}
                </select>
                <select
                  value={compareVerIdB}
                  onChange={(e) => setCompareVerIdB(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
                >
                  {project.versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.version_number} — {v.label}
                    </option>
                  ))}
                </select>
              </div>
              {parsedA && parsedB && (() => {
                const titlesB = new Set(parsedB.requirements.map((r) => r.title));
                const titlesA = new Set(parsedA.requirements.map((r) => r.title));
                const addedTitles = parsedA.requirements.filter((r) => !titlesB.has(r.title)).map((r) => r.title);
                const removedTitles = parsedB.requirements.filter((r) => !titlesA.has(r.title)).map((r) => r.title);
                return (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <p>
                      Requirements: <span className="font-mono">{parsedB.requirements.length}</span> →{' '}
                      <span className="font-mono font-semibold">{parsedA.requirements.length}</span>
                    </p>
                    <p>
                      Confirmed:{' '}
                      <span className="font-mono">
                        {parsedB.requirements.filter((r) => r.classification === 'CONFIRMED').length}
                      </span>{' '}
                      →{' '}
                      <span className="font-mono font-semibold text-emerald-700">
                        {parsedA.requirements.filter((r) => r.classification === 'CONFIRMED').length}
                      </span>
                    </p>
                    <p>
                      Open Questions:{' '}
                      <span className="font-mono">{parsedB.questions.filter((q) => !q.answered).length}</span> →{' '}
                      <span className="font-mono font-semibold">{parsedA.questions.filter((q) => !q.answered).length}</span>
                    </p>
                    {addedTitles.length > 0 && (
                      <p className="text-emerald-700">
                        <strong>Added:</strong> {addedTitles.join(', ')}
                      </p>
                    )}
                    {removedTitles.length > 0 && (
                      <p className="text-red-700">
                        <strong>Removed:</strong> {removedTitles.join(', ')}
                      </p>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>

      {/* 5. DECISION LEDGER */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Chronological Decision Ledger ({project.decisions.length})
        </h3>
        {project.decisions.length === 0 ? (
          <p className="text-xs text-slate-500">No decision ledger events recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {project.decisions.map((dec) => (
              <div key={dec.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-900">[{dec.event_type}] {dec.title}</span>
                  <p className="text-slate-600 mt-0.5">{dec.detail}</p>
                </div>
                <span className="font-mono text-slate-400 shrink-0">
                  {new Date(dec.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
