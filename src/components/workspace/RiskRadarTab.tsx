import React from 'react';
import { Activity, ShieldAlert } from 'lucide-react';
import type { FullProject } from '../../types/briefready';

interface RiskRadarTabProps {
  project: FullProject;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

export const RiskRadarTab: React.FC<RiskRadarTabProps> = ({ project }) => {
  const { riskRadar, briefDna, scopeRiskMeter } = project;
  const axes = riskRadar.axes;
  const cx = 170;
  const cy = 155;
  const maxR = 105;

  const radarPoints = axes
    .map((axis, idx) => {
      const angle = (360 / axes.length) * idx;
      const pt = polarToCartesian(cx, cy, (axis.score / 100) * maxR, angle);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');

  // Brief DNA 6-axis polygon
  const dnaDims = briefDna.dimensions;
  const dnaPoints = dnaDims
    .map((dim, idx) => {
      const angle = (360 / dnaDims.length) * idx;
      const pt = polarToCartesian(150, 140, (dim.score / 100) * 90, angle);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-6">
      {/* Top Overview */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* 7-Axis Risk Radar SVG */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">AI Risk Radar (7 Dimensions)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Multi-dimensional risk profile computed from verified scope, gaps, and approvals.
              </p>
            </div>
            <div className="text-right">
              <p
                className={`text-xl font-bold font-mono tabular-nums ${
                  riskRadar.overallLevel === 'Critical'
                    ? 'text-red-700'
                    : riskRadar.overallLevel === 'Elevated'
                      ? 'text-amber-700'
                      : 'text-slate-900'
                }`}
              >
                {riskRadar.overallRiskScore}/100
              </p>
              <p className="text-xs text-slate-500">{riskRadar.overallLevel} Overall Risk</p>
            </div>
          </div>

          <div className="flex justify-center overflow-x-auto">
            <svg width="340" height="310" viewBox="0 0 340 310" className="max-w-full h-auto">
              {[25, 50, 75, 100].map((ring) => {
                const pts = axes
                  .map((_, idx) => {
                    const pt = polarToCartesian(cx, cy, (ring / 100) * maxR, (360 / axes.length) * idx);
                    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
                  })
                  .join(' ');
                return (
                  <polygon
                    key={ring}
                    points={pts}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="1"
                  />
                );
              })}

              {axes.map((axis, idx) => {
                const angle = (360 / axes.length) * idx;
                const end = polarToCartesian(cx, cy, maxR, angle);
                const labelPt = polarToCartesian(cx, cy, maxR + 24, angle);
                const shortLabel = axis.category.replace(' Risk', '');
                return (
                  <g key={axis.category}>
                    <line x1={cx} y1={cy} x2={end.x} y2={end.y} stroke="#E2E8F0" strokeWidth="1" />
                    <text
                      x={labelPt.x}
                      y={labelPt.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize="10"
                      fontWeight="600"
                      fill="#475569"
                    >
                      {shortLabel}
                    </text>
                  </g>
                );
              })}

              <polygon
                points={radarPoints}
                fill="rgba(220, 38, 38, 0.16)"
                stroke="#DC2626"
                strokeWidth="2"
              />
              {axes.map((axis, idx) => {
                const angle = (360 / axes.length) * idx;
                const pt = polarToCartesian(cx, cy, (axis.score / 100) * maxR, angle);
                return <circle key={axis.category} cx={pt.x} cy={pt.y} r="3.5" fill="#DC2626" />;
              })}
            </svg>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
            <span className="text-slate-600 font-medium">Scope Risk Meter</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">{scopeRiskMeter}/100</span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${
                scopeRiskMeter >= 70 ? 'bg-red-600' : scopeRiskMeter >= 40 ? 'bg-amber-500' : 'bg-emerald-600'
              }`}
              style={{ width: `${scopeRiskMeter}%` }}
            />
          </div>
        </div>

        {/* Brief DNA Fingerprint */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600" />
                Brief DNA — Project Fingerprint
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {briefDna.signatureLabel} · Hash <span className="font-mono">{briefDna.fingerprintHash}</span>
              </p>
            </div>
          </div>

          <div className="flex justify-center overflow-x-auto">
            <svg width="300" height="280" viewBox="0 0 300 280" className="max-w-full h-auto">
              {[25, 50, 75, 100].map((ring) => {
                const pts = dnaDims
                  .map((_, idx) => {
                    const pt = polarToCartesian(150, 140, (ring / 100) * 90, (360 / dnaDims.length) * idx);
                    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
                  })
                  .join(' ');
                return <polygon key={ring} points={pts} fill="none" stroke="#E2E8F0" strokeWidth="1" />;
              })}
              {dnaDims.map((dim, idx) => {
                const angle = (360 / dnaDims.length) * idx;
                const end = polarToCartesian(150, 140, 90, angle);
                const lbl = polarToCartesian(150, 140, 112, angle);
                return (
                  <g key={dim.axis}>
                    <line x1="150" y1="140" x2={end.x} y2={end.y} stroke="#E2E8F0" strokeWidth="1" />
                    <text x={lbl.x} y={lbl.y} textAnchor="middle" dominantBaseline="middle" fontSize="10" fontWeight="600" fill="#334155">
                      {dim.axis}
                    </text>
                  </g>
                );
              })}
              <polygon points={dnaPoints} fill="rgba(37, 99, 235, 0.16)" stroke="#2563EB" strokeWidth="2" />
              {dnaDims.map((dim, idx) => {
                const pt = polarToCartesian(150, 140, (dim.score / 100) * 90, (360 / dnaDims.length) * idx);
                return <circle key={dim.axis} cx={pt.x} cy={pt.y} r="3.5" fill="#2563EB" />;
              })}
            </svg>
          </div>

          <div className="grid sm:grid-cols-2 gap-2 text-xs">
            {dnaDims.map((d) => (
              <div key={d.axis} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="flex justify-between font-semibold text-slate-900">
                  <span>{d.axis}</span>
                  <span className="font-mono tabular-nums">{d.score}/100</span>
                </div>
                <p className="text-slate-500 mt-0.5">{d.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 7 Detailed Risk Axis Cards */}
      <div className="grid md:grid-cols-2 gap-4">
        {axes.map((axis) => (
          <div key={axis.category} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
                <ShieldAlert
                  className={`w-4 h-4 shrink-0 ${
                    axis.severity === 'Critical'
                      ? 'text-red-600'
                      : axis.severity === 'High'
                        ? 'text-amber-600'
                        : 'text-slate-500'
                  }`}
                />
                {axis.category}
              </span>
              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                Score {axis.score}/100 · {axis.severity} · {axis.likelihood} Likelihood
              </span>
            </div>

            <div className="text-slate-500 font-medium">Status: {axis.status}</div>
            <p className="text-slate-700">{axis.explanation}</p>
            <p className="text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
              <strong>Evidence:</strong> {axis.evidence}
            </p>
            <p className="text-blue-700">
              <strong>Recommended Mitigation:</strong> {axis.mitigation}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
