import React, { useState } from 'react';
import { BookOpen, Check, FlaskConical, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import type { FullProject, ProjectState } from '../../types/briefready';

interface QualityLabTabProps {
  project: FullProject;
  onProjectChange: (project: FullProject) => void;
  onUpdateState: (nextState: ProjectState, activityMsg?: string) => Promise<void>;
}

export const QualityLabTab: React.FC<QualityLabTabProps> = ({
  project,
  onProjectChange,
  onUpdateState,
}) => {
  const { state } = project;
  const [auditing, setAuditing] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ruleName, setRuleName] = useState('');
  const [ruleDesc, setRuleDesc] = useState('');

  const handleRunAudit = async () => {
    setAuditing(true);
    setError(null);
    setAiNotice(null);
    try {
      const res = await api.runAudit(project.id, true);
      onProjectChange(res.project);
      if (res.aiNotice) setAiNotice(res.aiNotice);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Quality Lab audit failed.');
    } finally {
      setAuditing(false);
    }
  };

  const report = state.lastAuditReport;

  return (
    <div className="space-y-6">
      {/* Header & Re-run Audit */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Quality Lab — Second-Stage Brief Auditor
            </h2>
          </div>
          <p className="text-xs text-slate-600 mt-1 max-w-2xl">
            Independently audits the edited brief against the original client request and approved clarifications to catch unsupported claims, vague phrasing, lost requirements, and unverified assumptions.
          </p>
        </div>
        <button
          type="button"
          disabled={auditing}
          onClick={handleRunAudit}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${auditing ? 'animate-spin' : ''}`} />
          {auditing ? 'Running Audit...' : report ? 'Re-run Audit' : 'Run Quality Audit'}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      )}
      {aiNotice && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
          Note: {aiNotice}
        </div>
      )}

      {/* Audit Report */}
      {!report ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          No audit run yet for this brief. Click &ldquo;Run Quality Audit&rdquo; after analyzing or editing your brief.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">{report.summary}</h3>
              <p className="text-xs text-slate-500 font-mono mt-0.5">
                Last audited: {new Date(report.runAt).toLocaleString()}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
            {report.disclaimer}
          </p>

          {report.findings.length === 0 ? (
            <div className="p-6 text-center text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl">
              Zero unsupported claims or trace errors detected in the latest audit.
            </div>
          ) : (
            <div className="space-y-3">
              {report.findings.map((f) => (
                <div key={f.id} className="p-4 border border-slate-200 rounded-xl space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-800">{f.id}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          f.severity === 'Critical'
                            ? 'text-red-700'
                            : f.severity === 'High'
                              ? 'text-amber-700'
                              : 'text-slate-700'
                        }`}
                      >
                        {f.severity}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-500">{f.source}</span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const nextFindings = report.findings.map((item) =>
                          item.id === f.id ? { ...item, resolved: !item.resolved } : item
                        );
                        await onUpdateState({
                          ...state,
                          lastAuditReport: { ...report, findings: nextFindings },
                        });
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium ${
                        f.resolved
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                      {f.resolved ? 'Resolved' : 'Mark Resolved'}
                    </button>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{f.finding}</p>
                  <p className="text-slate-600">{f.explanation}</p>
                  <p className="text-blue-700">
                    <strong>Suggested correction:</strong> {f.suggestedCorrection}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Assumption Firewall Log */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Assumption Firewall Verification Log ({state.firewallLogs.length})
          </h3>
        </div>
        <p className="text-xs text-slate-500">
          Server-side safeguard checks that automatically block or downgrade unverified claims, budgets, and timelines.
        </p>
        {state.firewallLogs.length === 0 ? (
          <p className="text-xs text-slate-500">No firewall interventions were needed on the current brief.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {state.firewallLogs.map((log) => (
              <div key={log.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-semibold text-slate-800">{log.rule}</span>
                  <span className="text-slate-500"> ({log.itemRef}): </span>
                  <span className="text-slate-700">{log.actionTaken}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Terminology Dictionary & Custom Industry Rules */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-600" />
            <h3 className="font-display text-sm font-semibold text-slate-900">Smart Terminology Dictionary</h3>
          </div>
          {state.terminology.length === 0 ? (
            <p className="text-xs text-slate-500">Run AI Analysis to populate project-specific terms.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {state.terminology.map((t, i) => (
                <div key={i} className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="font-semibold text-slate-900">{t.term}</p>
                  <p className="text-slate-600 mt-0.5">{t.plainMeaning}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900">Custom Industry Rules</h3>
          <div className="space-y-2">
            <input
              type="text"
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="Rule name (e.g., GDPR Cookie Consent Check)"
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={ruleDesc}
                onChange={(e) => setRuleDesc(e.target.value)}
                placeholder="What must be verified before approval..."
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!ruleName.trim() || !ruleDesc.trim()) return;
                  const next = [
                    ...state.customRules,
                    {
                      id: `RULE-${Date.now()}`,
                      category: state.metadata.category,
                      ruleName: ruleName.trim(),
                      checkDescription: ruleDesc.trim(),
                      enabled: true,
                    },
                  ];
                  await onUpdateState({ ...state, customRules: next });
                  setRuleName('');
                  setRuleDesc('');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </div>
          {state.customRules.map((r) => (
            <div key={r.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
              <p className="font-semibold text-slate-800">{r.ruleName}</p>
              <p className="text-slate-600">{r.checkDescription}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
