import React, { useState } from 'react';
import { Bot, RefreshCw, Send, Sparkles, User } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import type { FullProject } from '../../types/briefready';

interface CopilotTabProps {
  project: FullProject;
  onProjectChange: (project: FullProject) => void;
}

const QUICK_ACTIONS = [
  'What should we do first?',
  'Summarize this project.',
  'What is still unclear?',
  'What should we ask the client?',
  'What should the designer know?',
  'What are the next steps?',
  'How can I improve my readiness score?',
  'Can we start development?',
];

export const CopilotTab: React.FC<CopilotTabProps> = ({ project, onProjectChange }) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const messages = project.copilotMessages ?? [];

  const handleAsk = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;
    setError(null);
    setLastFailedQuestion(null);
    setLoading(true);
    try {
      const res = await api.askCopilot(project.id, trimmed);
      onProjectChange(res.project);
      setInput('');
    } catch (err) {
      setLastFailedQuestion(trimmed);
      setError(err instanceof ApiError ? err.message : 'Failed to reach AI Project Copilot.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      {/* Left Sidebar: Quick Actions + Context Summary */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="font-display text-sm font-semibold text-slate-900">Quick Copilot Actions</h2>
          </div>
          <p className="text-xs text-slate-500">
            Grounded strictly in your current project requirements, gaps, risks, and readiness score ({project.readiness.score?.score ?? 0}/100).
          </p>
          <div className="space-y-2">
            {QUICK_ACTIONS.map((qa) => (
              <button
                key={qa}
                type="button"
                disabled={loading}
                onClick={() => handleAsk(qa)}
                className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 hover:border-blue-300 rounded-xl transition-subtle disabled:opacity-50"
              >
                {qa}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-xs">
          <h3 className="font-display text-sm font-semibold text-slate-900">Active Context Snapshot</h3>
          <div className="flex justify-between text-slate-600">
            <span>Readiness Score</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {project.readiness.score?.score ?? 0}/100 ({project.readiness.score?.band ?? 'Incomplete'})
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Confirmed / Unclear / Missing</span>
            <span className="font-mono tabular-nums">
              {project.state.requirements.filter((r) => r.classification === 'CONFIRMED').length} /{' '}
              {project.state.requirements.filter((r) => r.classification === 'UNCLEAR').length} /{' '}
              {project.state.requirements.filter((r) => r.classification === 'MISSING').length}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Open Questions</span>
            <span className="font-mono tabular-nums">{project.state.questions.filter((q) => !q.answered).length}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Scope Risk Meter</span>
            <span className="font-mono tabular-nums">{project.scopeRiskMeter}/100</span>
          </div>
        </div>
      </div>

      {/* Right Main Chat Area */}
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[540px] max-h-[75vh]">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">AI Project Copilot — Ask AI</h2>
            <p className="text-xs text-slate-500">
              Evidence-based guidance for &ldquo;{project.title}&rdquo;. Responses are saved to project history.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">{messages.length} messages</span>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Bot className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800">Ask anything about this project</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Click any quick action on the left or ask your own question below to get project-specific guidance without invented details.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-4 h-4" />
                  </div>
                )}
                <div
                  className={`max-w-[85%] rounded-xl p-4 text-sm space-y-2 ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  <p className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">{msg.content}</p>
                  {msg.role === 'assistant' && msg.suggestedActions && msg.suggestedActions.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 space-y-1">
                      <p className="text-xs font-semibold text-slate-700">Suggested Follow-up Actions:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.suggestedActions.map((act, idx) => (
                          <button
                            key={idx}
                            type="button"
                            disabled={loading}
                            onClick={() => handleAsk(act)}
                            className="text-left px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 hover:border-blue-400 hover:text-blue-700 transition-subtle"
                          >
                            {act}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <p
                    className={`text-[11px] font-mono ${
                      msg.role === 'user' ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    {new Date(msg.created_at).toLocaleTimeString()}
                  </p>
                </div>
                {msg.role === 'user' && (
                  <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {error && (
          <div className="mx-5 mb-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-3">
            <span>{error}</span>
            {lastFailedQuestion && (
              <button
                type="button"
                onClick={() => handleAsk(lastFailedQuestion)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-red-300 rounded-lg font-medium text-red-800 hover:bg-red-100 shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            )}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk(input);
          }}
          className="p-4 border-t border-slate-200 flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={loading}
            placeholder="Ask AI Copilot about scope, blockers, missing decisions, or next steps..."
            className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            {loading ? 'Thinking...' : 'Ask AI'}
          </button>
        </form>
      </div>
    </div>
  );
};
