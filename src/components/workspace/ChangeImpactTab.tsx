import React, { useState } from 'react';
import { ArrowRight, GitCompare, RefreshCw } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import type { FullProject } from '../../types/briefready';

interface ChangeImpactTabProps {
  project: FullProject;
  onProjectChange: (project: FullProject) => void;
}

export const ChangeImpactTab: React.FC<ChangeImpactTabProps> = ({ project, onProjectChange }) => {
  const [updatedRequestText, setUpdatedRequestText] = useState(project.original_request);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reports = project.state.changeImpactReports ?? [];

  const handleAnalyze = async () => {
    if (updatedRequestText.trim().length < 5) {
      setError('Enter the updated client request or revision message to compare.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.analyzeChangeImpact(project.id, updatedRequestText);
      onProjectChange(res.project);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Change impact analysis failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            AI Change Impact Analyzer (Before vs After Request Comparison)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Paste a revised client message or updated brief request below. BriefReady compares it against the current project baseline and estimates Readiness Score &amp; Scope Risk deltas before any official update occurs.
          </p>
        </div>

        <textarea
          rows={6}
          value={updatedRequestText}
          onChange={(e) => setUpdatedRequestText(e.target.value)}
          placeholder="Paste the updated client request text here..."
          className="w-full p-3.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
        />

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={handleAnalyze}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-red-300 rounded-lg font-medium"
            >
              <RefreshCw className="w-3 h-3" />
              Retry
            </button>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={loading}
            onClick={handleAnalyze}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50"
          >
            <GitCompare className="w-3.5 h-3.5" />
            {loading ? 'Comparing Versions...' : 'Run Before-vs-After Impact Analysis'}
          </button>
        </div>
      </div>

      {reports.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          No change impact comparisons generated yet. Submit a revised request above to inspect impact.
        </div>
      ) : (
        <div className="space-y-5">
          {reports.map((rep) => (
            <div key={rep.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <span className="font-mono font-semibold text-slate-900">{rep.id}</span>
                  <span className="text-slate-400"> · </span>
                  <span className="text-slate-500">{new Date(rep.createdAt).toLocaleString()}</span>
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-slate-800">
                    Readiness: {rep.readinessBefore} <ArrowRight className="w-3 h-3" />{' '}
                    <strong className={rep.readinessAfterEstimate >= rep.readinessBefore ? 'text-emerald-700' : 'text-amber-700'}>
                      {rep.readinessAfterEstimate} (est.)
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-800">
                    Scope Risk: {rep.scopeRiskBefore} <ArrowRight className="w-3 h-3" />{' '}
                    <strong className={rep.scopeRiskAfterEstimate <= rep.scopeRiskBefore ? 'text-emerald-700' : 'text-red-700'}>
                      {rep.scopeRiskAfterEstimate} (est.)
                    </strong>
                  </span>
                </div>
              </div>

              <p className="text-sm text-slate-800">{rep.summary}</p>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="font-semibold text-emerald-800 mb-1">Added Requirements ({rep.addedRequirements.length})</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {rep.addedRequirements.length > 0 ? rep.addedRequirements.map((x, i) => <li key={i}>{x}</li>) : <li>None</li>}
                  </ul>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="font-semibold text-amber-800 mb-1">Modified Requirements ({rep.modifiedRequirements.length})</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {rep.modifiedRequirements.length > 0 ? rep.modifiedRequirements.map((x, i) => <li key={i}>{x}</li>) : <li>None</li>}
                  </ul>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="font-semibold text-red-800 mb-1">Removed Requirements ({rep.removedRequirements.length})</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {rep.removedRequirements.length > 0 ? rep.removedRequirements.map((x, i) => <li key={i}>{x}</li>) : <li>None</li>}
                  </ul>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="font-semibold text-slate-900 mb-1">Changed Deliverables</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {rep.changedDeliverables.length > 0 ? rep.changedDeliverables.map((x, i) => <li key={i}>{x}</li>) : <li>None</li>}
                  </ul>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="font-semibold text-slate-900 mb-1">Dependencies &amp; Criteria Affected</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {[...rep.changedDependencies, ...rep.affectedAcceptanceCriteria].length > 0
                      ? [...rep.changedDependencies, ...rep.affectedAcceptanceCriteria].map((x, i) => <li key={i}>{x}</li>)
                      : <li>None</li>}
                  </ul>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="font-semibold text-red-800 mb-1">New Risks Flagged</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {rep.newRisks.length > 0 ? rep.newRisks.map((x, i) => <li key={i}>{x}</li>) : <li>None</li>}
                  </ul>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
