import React, { useEffect, useState } from 'react';
import { AlertOctagon, Check, GitCompare, ShieldAlert, Sparkles, X } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import type { FullProject, PriorityLevel, ProjectState } from '../../types/briefready';

interface ScopeGuardTabProps {
  project: FullProject;
  onProjectChange: (project: FullProject) => void;
  onUpdateState: (nextState: ProjectState, activityMsg?: string) => Promise<void>;
}

type ScopeSubView = 'risks' | 'what-if' | 'scope-change' | 'expectations' | 'drift';

const WHAT_IF_PRESETS = [
  'Budget is reduced by 30%',
  'Deadline moves 2 weeks earlier',
  'Client adds an extra feature module mid-project',
  'Client delays providing copy and brand assets by 2 weeks',
  'Key third-party technical dependency becomes unavailable',
  'Project scope doubles in size',
];

export const ScopeGuardTab: React.FC<ScopeGuardTabProps> = ({
  project,
  onProjectChange,
  onUpdateState,
}) => {
  const { state, scopeRiskMeter } = project;
  const [subView, setSubView] = useState<ScopeSubView>('risks');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | PriorityLevel>('ALL');
  const [justificationDrafts, setJustificationDrafts] = useState<Record<string, string>>({});
  const [scenarioInput, setScenarioInput] = useState('');
  const [simLoading, setSimLoading] = useState(false);
  const [changeInput, setChangeInput] = useState('');
  const [changeLoading, setChangeLoading] = useState(false);
  const [interpretationInput, setInterpretationInput] = useState(project.freelancer_interpretation || '');
  const [expectationLoading, setExpectationLoading] = useState(false);
  const [driftData, setDriftData] = useState<{
    hasFrozenBaseline: boolean;
    addedRequirements: string[];
    removedRequirements: string[];
    modifiedRequirements: string[];
    deliverableChanges: string[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (subView === 'drift') {
      api.getScopeDrift(project.id).then((res) => setDriftData(res.drift)).catch(() => {});
    }
  }, [subView, project.id, project.current_version, project.frozen_at]);

  const filteredRisks = state.scopeRisks.filter((r) =>
    severityFilter === 'ALL' ? true : r.severity === severityFilter
  );

  // Risk Heatmap Matrix
  const categories = Array.from(new Set(state.scopeRisks.map((r) => r.category)));
  const severities: PriorityLevel[] = ['Critical', 'High', 'Medium', 'Low'];

  const handleResolveRisk = async (riskId: string) => {
    const justification = justificationDrafts[riskId]?.trim();
    if (!justification) {
      setError('You must record a resolution decision or justification before marking a ScopeGuard risk resolved.');
      return;
    }
    setError(null);
    const nextRisks = state.scopeRisks.map((r) =>
      r.id === riskId ? { ...r, resolved: true, resolutionJustification: justification } : r
    );
    await onUpdateState({ ...state, scopeRisks: nextRisks }, `Resolved ScopeGuard risk ${riskId}: ${justification}`);
  };

  return (
    <div className="space-y-6">
      {/* Scope Risk Meter (Feature 4) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">Scope Creep &amp; Risk Exposure Meter</h2>
            <p className="text-xs text-slate-500">
              Combines open ScopeGuard triggers, unresolved ambiguities, missing decisions, contradictions, and unconfirmed assumptions.
            </p>
          </div>
          <span
            className={`text-lg font-bold font-mono tabular-nums ${
              scopeRiskMeter >= 70 ? 'text-red-700' : scopeRiskMeter >= 40 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {scopeRiskMeter}/100 ({scopeRiskMeter >= 70 ? 'Critical Risk' : scopeRiskMeter >= 40 ? 'Elevated Risk' : 'Controlled Risk'})
          </span>
        </div>
        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all ${
              scopeRiskMeter >= 70 ? 'bg-red-600' : scopeRiskMeter >= 40 ? 'bg-amber-500' : 'bg-emerald-600'
            }`}
            style={{ width: `${scopeRiskMeter}%` }}
          />
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-1">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
          {[
            { id: 'risks', label: `Risks & Heatmap (${state.scopeRisks.length})` },
            { id: 'what-if', label: 'What-If Simulator' },
            { id: 'scope-change', label: `Change Impact (${state.scopeChanges.length})` },
            { id: 'expectations', label: 'Expectation & Disagreement' },
            { id: 'drift', label: 'Scope Drift Monitor' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubView(t.id as ScopeSubView)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
                subView === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      )}

      {/* 1. RISKS & HEATMAP */}
      {subView === 'risks' && (
        <div className="space-y-6">
          {/* Risk Heatmap */}
          {categories.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
                Project Risk Heatmap (Open Risks by Category &amp; Severity)
              </h3>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="text-left py-2 pr-4 font-medium">Risk Category</th>
                    {severities.map((sev) => (
                      <th key={sev} className="text-center py-2 px-3 font-medium">
                        {sev}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {categories.map((cat) => (
                    <tr key={cat}>
                      <td className="py-2 pr-4 font-medium text-slate-800">{cat}</td>
                      {severities.map((sev) => {
                        const cnt = state.scopeRisks.filter(
                          (r) => !r.resolved && r.category === cat && r.severity === sev
                        ).length;
                        return (
                          <td key={sev} className="py-2 px-3 text-center font-mono tabular-nums">
                            <span
                              className={`inline-block min-w-[28px] py-0.5 px-2 rounded ${
                                cnt === 0
                                  ? 'text-slate-300'
                                  : sev === 'Critical'
                                    ? 'bg-red-100 text-red-800 font-semibold'
                                    : sev === 'High'
                                      ? 'bg-amber-100 text-amber-800 font-semibold'
                                      : 'bg-slate-100 text-slate-800'
                              }`}
                            >
                              {cnt}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
            {(['ALL', 'Critical', 'High', 'Medium', 'Low'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
                  severityFilter === sev ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {sev === 'ALL' ? `All (${state.scopeRisks.length})` : sev}
              </button>
            ))}
          </div>

          {filteredRisks.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              No ScopeGuard risks match this severity filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRisks.map((risk) => (
                <div key={risk.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-slate-500">
                      <span className="font-mono font-semibold text-slate-800">{risk.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{risk.category}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          risk.severity === 'Critical'
                            ? 'text-red-700'
                            : risk.severity === 'High'
                              ? 'text-amber-700'
                              : 'text-slate-700'
                        }`}
                      >
                        {risk.severity}
                      </span>
                    </div>
                    <span className={`font-medium ${risk.resolved ? 'text-emerald-700' : 'text-red-700'}`}>
                      {risk.resolved ? 'Resolved' : 'Open Risk'}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                    {risk.title}
                  </h3>

                  {risk.supportingSource && (
                    <p className="text-xs text-slate-500 italic">Source: &ldquo;{risk.supportingSource}&rdquo;</p>
                  )}

                  <div className="grid sm:grid-cols-2 gap-3 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    <div>
                      <p className="font-semibold text-slate-800">Explanation</p>
                      <p className="text-slate-600 mt-1">{risk.explanation}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800">Potential Impact</p>
                      <p className="text-slate-600 mt-1">{risk.potentialImpact}</p>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700">
                    <strong>Suggested Resolution:</strong> {risk.suggestedResolution}
                  </p>

                  {!risk.resolved ? (
                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        value={justificationDrafts[risk.id] ?? ''}
                        onChange={(e) =>
                          setJustificationDrafts((prev) => ({ ...prev, [risk.id]: e.target.value }))
                        }
                        placeholder="Record decision or justification required to resolve..."
                        className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => handleResolveRisk(risk.id)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Resolve with Justification
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs font-medium text-emerald-700">
                      Recorded Justification: {risk.resolutionJustification}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. WHAT-IF SCOPE SIMULATOR */}
      {subView === 'what-if' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">What-If Project Simulator</h3>
              <p className="text-xs text-slate-500 mt-1">
                Simulate alternative interpretations or constraints. All outputs are explicitly labeled as hypothetical estimates and never alter confirmed scope automatically.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700">Interactive Quick Scenarios:</p>
              <div className="flex flex-wrap gap-2">
                {WHAT_IF_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={simLoading}
                    onClick={async () => {
                      setSimLoading(true);
                      setError(null);
                      try {
                        const res = await api.runWhatIf(project.id, preset);
                        onProjectChange(res.project);
                      } catch (err) {
                        setError(err instanceof ApiError ? err.message : 'Simulation failed.');
                      } finally {
                        setSimLoading(false);
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg text-slate-700 hover:border-blue-400 hover:text-blue-700 disabled:opacity-50 transition-subtle"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={scenarioInput}
                onChange={(e) => setScenarioInput(e.target.value)}
                placeholder="Or enter a custom hypothetical scenario (e.g., 10 pages with blog and booking form)..."
                className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-xl"
              />
              <button
                type="button"
                disabled={simLoading || !scenarioInput.trim()}
                onClick={async () => {
                  setSimLoading(true);
                  setError(null);
                  try {
                    const res = await api.runWhatIf(project.id, scenarioInput);
                    onProjectChange(res.project);
                    setScenarioInput('');
                  } catch (err) {
                    setError(err instanceof ApiError ? err.message : 'Simulation failed.');
                  } finally {
                    setSimLoading(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {simLoading ? 'Simulating...' : 'Run Hypothetical Simulation'}
              </button>
            </div>
          </div>

          {state.whatIfScenarios.map((sim) => (
            <div key={sim.id} className="bg-white border border-violet-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-slate-900">{sim.scenarioName}</h4>
                <span className="text-xs font-mono font-semibold text-violet-700">HYPOTHETICAL ESTIMATE</span>
              </div>
              <p className="text-xs text-violet-800 bg-violet-50 border border-violet-200 rounded-lg px-3 py-2">
                {sim.hypotheticalNote}
              </p>

              {sim.estimatedImpact && (
                <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="font-semibold text-slate-700">Scope</p>
                    <p className="text-slate-600 mt-0.5">{sim.estimatedImpact.scope}</p>
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="font-semibold text-slate-700">Workload</p>
                    <p className="text-slate-600 mt-0.5">{sim.estimatedImpact.workload}</p>
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="font-semibold text-slate-700">Timeline</p>
                    <p className="text-slate-600 mt-0.5">{sim.estimatedImpact.timeline}</p>
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="font-semibold text-slate-700">Dependencies</p>
                    <p className="text-slate-600 mt-0.5">{sim.estimatedImpact.dependencies}</p>
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="font-semibold text-slate-700">Risk Impact</p>
                    <p className="text-slate-600 mt-0.5">{sim.estimatedImpact.risk}</p>
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="font-semibold text-slate-700">Readiness Delta</p>
                    <p
                      className={`font-mono font-bold mt-0.5 tabular-nums ${
                        sim.estimatedImpact.readinessScoreDelta >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {sim.estimatedImpact.readinessScoreDelta >= 0 ? '+' : ''}
                      {sim.estimatedImpact.readinessScoreDelta} pts
                    </p>
                  </div>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="font-semibold text-slate-800 mb-1">Deliverable Differences</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600">
                    {sim.deliverableDifferences.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-800 mb-1">Additional Functionality</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600">
                    {sim.additionalFunctionality.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-800 mb-1">Dependencies &amp; Scope Implications</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600">
                    {[...sim.dependencies, ...sim.scopeImplications].map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-800 mb-1">New Questions &amp; Risks</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600">
                    {[...sim.newQuestions, ...sim.potentialRisks].map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 3. SCOPE CHANGE IMPACT ANALYZER */}
      {subView === 'scope-change' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">Scope Change Impact Analyzer</h3>
              <p className="text-xs text-slate-500 mt-1">
                Enter a proposed new client feature or change request. Official scope only updates if you explicitly confirm it.
              </p>
            </div>
            <textarea
              rows={3}
              value={changeInput}
              onChange={(e) => setChangeInput(e.target.value)}
              placeholder="Paste the proposed scope change request (e.g., Client now asks to add multi-language checkout and blog CMS)..."
              className="w-full p-3 text-sm border border-slate-300 rounded-xl"
            />
            <button
              type="button"
              disabled={changeLoading || !changeInput.trim()}
              onClick={async () => {
                setChangeLoading(true);
                setError(null);
                try {
                  const res = await api.analyzeScopeChange(project.id, changeInput);
                  onProjectChange(res.project);
                  setChangeInput('');
                } catch (err) {
                  setError(err instanceof ApiError ? err.message : 'Change analysis failed.');
                } finally {
                  setChangeLoading(false);
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50"
            >
              <GitCompare className="w-3.5 h-3.5" />
              {changeLoading ? 'Analyzing Impact...' : 'Analyze Scope Change Impact'}
            </button>
          </div>

          {state.scopeChanges.map((chg) => (
            <div key={chg.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-900">{chg.id}</span>
                <span
                  className={`font-semibold ${
                    chg.status === 'applied'
                      ? 'text-emerald-700'
                      : chg.status === 'rejected'
                        ? 'text-slate-500'
                        : 'text-amber-700'
                  }`}
                >
                  {chg.status === 'pending_confirmation'
                    ? 'Awaiting Human Confirmation'
                    : chg.status === 'applied'
                      ? 'Applied to Brief'
                      : 'Rejected'}
                </span>
              </div>
              <p className="text-sm text-slate-800 bg-slate-50 p-3 rounded-lg border border-slate-200">
                {chg.requestText}
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <p className="font-semibold text-slate-800">New Requirements</p>
                  <ul className="list-disc pl-4 text-slate-600 mt-1">
                    {chg.newRequirements.length > 0 ? chg.newRequirements.map((x, i) => <li key={i}>{x}</li>) : <li>None</li>}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Modified / Affected Deliverables</p>
                  <ul className="list-disc pl-4 text-slate-600 mt-1">
                    {[...chg.modifiedRequirements, ...chg.affectedDeliverables].length > 0
                      ? [...chg.modifiedRequirements, ...chg.affectedDeliverables].map((x, i) => <li key={i}>{x}</li>)
                      : <li>None</li>}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Affected Acceptance Criteria &amp; Dependencies</p>
                  <ul className="list-disc pl-4 text-slate-600 mt-1">
                    {[...chg.affectedAcceptanceCriteria, ...chg.newDependencies].length > 0
                      ? [...chg.affectedAcceptanceCriteria, ...chg.newDependencies].map((x, i) => <li key={i}>{x}</li>)
                      : <li>None</li>}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-800">New Questions &amp; Risks</p>
                  <ul className="list-disc pl-4 text-slate-600 mt-1">
                    {[...chg.newQuestions, ...chg.potentialRisks].length > 0
                      ? [...chg.newQuestions, ...chg.potentialRisks].map((x, i) => <li key={i}>{x}</li>)
                      : <li>None</li>}
                  </ul>
                </div>
              </div>

              {chg.status === 'pending_confirmation' && (
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await api.applyScopeChange(project.id, { changeId: chg.id, action: 'apply' });
                      onProjectChange(res.project);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded-lg font-medium hover:bg-slate-800"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Confirm &amp; Apply to Official Scope
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await api.applyScopeChange(project.id, { changeId: chg.id, action: 'reject' });
                      onProjectChange(res.project);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg font-medium hover:bg-slate-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    Reject Change
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 4. CLIENT EXPECTATION SIMULATOR & DISAGREEMENT PREDICTOR */}
      {subView === 'expectations' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Client Expectation Simulator &amp; Pre-Development Disagreement Predictor
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Compare what the client literally said, how you interpret it, and what the proposed brief states.
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Your Interpretation / Assumptions as Builder
              </label>
              <textarea
                rows={3}
                value={interpretationInput}
                onChange={(e) => setInterpretationInput(e.target.value)}
                placeholder="Describe what you assume the client means (e.g., I assume 5 static pages using a standard template with 2 revision rounds)..."
                className="w-full p-3 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <button
              type="button"
              disabled={expectationLoading}
              onClick={async () => {
                setExpectationLoading(true);
                setError(null);
                try {
                  const res = await api.analyzeExpectations(project.id, interpretationInput);
                  onProjectChange(res.project);
                } catch (err) {
                  setError(err instanceof ApiError ? err.message : 'Expectation comparison failed.');
                } finally {
                  setExpectationLoading(false);
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50"
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              {expectationLoading ? 'Comparing Expectations...' : 'Run Expectation & Disagreement Check'}
            </button>
          </div>

          {state.expectationComparison && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
              <div className="grid md:grid-cols-3 gap-4">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="font-semibold text-slate-900 mb-1">What Client Said</p>
                  <p className="text-slate-600">{state.expectationComparison.clientSaid}</p>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="font-semibold text-slate-900 mb-1">What You Understood</p>
                  <p className="text-slate-600">{state.expectationComparison.freelancerUnderstood}</p>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="font-semibold text-slate-900 mb-1">What Brief Contains</p>
                  <p className="text-slate-600">{state.expectationComparison.briefContains}</p>
                </div>
              </div>

              {state.expectationComparison.mismatches.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-semibold text-slate-900">Detected Expectation Mismatches</h4>
                  {state.expectationComparison.mismatches.map((m, i) => (
                    <div key={i} className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1">
                      <p className="font-semibold text-amber-900">{m.area}</p>
                      <p className="text-slate-700">{m.difference}</p>
                      <p className="text-blue-700">
                        <strong>Ask:</strong> {m.suggestedQuestion}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {state.expectationComparison.disagreementRisks.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-semibold text-slate-900">Pre-Development Disagreement Predictor</h4>
                  {state.expectationComparison.disagreementRisks.map((d, i) => (
                    <div key={i} className="p-3 bg-red-50 border border-red-200 rounded-xl space-y-1">
                      <p className="font-semibold text-red-900">{d.area}</p>
                      <p className="text-slate-700">
                        <strong>Evidence:</strong> {d.evidence}
                      </p>
                      <p className="text-blue-700">
                        <strong>Question:</strong> {d.suggestedQuestion}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 5. SCOPE DRIFT MONITOR */}
      {subView === 'drift' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">Scope Drift Monitor</h3>
              <p className="text-slate-500 mt-0.5">
                Compares your current brief requirements against your recorded Scope Freeze Snapshot.
              </p>
            </div>
            {project.frozen_at && (
              <span className="font-mono text-slate-600">
                Baseline frozen: {new Date(project.frozen_at).toLocaleString()}
              </span>
            )}
          </div>

          {!driftData?.hasFrozenBaseline ? (
            <p className="text-sm text-slate-600 py-4">
              No Scope Freeze Snapshot has been locked yet. Freeze a baseline in the <strong>Readiness &amp; Approval</strong> tab once initial scope is agreed.
            </p>
          ) : (
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <p className="font-semibold text-slate-900 mb-1">Added Requirements ({driftData.addedRequirements.length})</p>
                <ul className="list-disc pl-4 text-slate-600 space-y-1">
                  {driftData.addedRequirements.length > 0
                    ? driftData.addedRequirements.map((x, i) => <li key={i}>{x}</li>)
                    : <li>None</li>}
                </ul>
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <p className="font-semibold text-slate-900 mb-1">Modified / Removed ({driftData.modifiedRequirements.length + driftData.removedRequirements.length})</p>
                <ul className="list-disc pl-4 text-slate-600 space-y-1">
                  {[...driftData.modifiedRequirements, ...driftData.removedRequirements].length > 0
                    ? [...driftData.modifiedRequirements, ...driftData.removedRequirements].map((x, i) => <li key={i}>{x}</li>)
                    : <li>No drift detected</li>}
                </ul>
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <p className="font-semibold text-slate-900 mb-1">Deliverable Changes ({driftData.deliverableChanges.length})</p>
                <ul className="list-disc pl-4 text-slate-600 space-y-1">
                  {driftData.deliverableChanges.length > 0
                    ? driftData.deliverableChanges.map((x, i) => <li key={i}>{x}</li>)
                    : <li>No deliverable drift</li>}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
