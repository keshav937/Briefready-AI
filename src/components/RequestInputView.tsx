import React, { useState } from 'react';
import { AlertCircle, Eraser, Mic, MicOff, Save, Sparkles } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useSpeechToText } from '../hooks/useSpeechToText';
import { PROJECT_CATEGORIES, type FullProject, type ProjectCategory } from '../types/briefready';

interface RequestInputViewProps {
  initialRequest?: string;
  initialCategory?: ProjectCategory;
  onProjectCreatedAndAnalyzed: (project: FullProject) => void;
  onDraftSaved: (project: FullProject) => void;
}

const EXAMPLE_REQUESTS: Array<{ label: string; category: ProjectCategory; text: string }> = [
  {
    label: 'Vague Request (Test 1)',
    category: 'Website development',
    text: 'Build a modern website quickly.',
  },
  {
    label: 'Detailed 5-Page Website (Test 2)',
    category: 'Website development',
    text: 'Build a five-page company website with Home, About, Services, Portfolio and Contact pages. The client will provide the content. Delivery is required by 30 January 2027.',
  },
  {
    label: 'Contradictory Request (Test 3)',
    category: 'Website development',
    text: 'The website must contain exactly three pages. It must also have five separate pages.',
  },
  {
    label: 'Duplicate Requirements (Test 4)',
    category: 'Website development',
    text: 'The website must work on mobile devices. It should also support smartphones.',
  },
  {
    label: 'E-Commerce Missing Details (Test 5)',
    category: 'E-commerce',
    text: 'Create an online store for my clothing brand.',
  },
];

export const RequestInputView: React.FC<RequestInputViewProps> = ({
  initialRequest = '',
  initialCategory = 'Other',
  onProjectCreatedAndAnalyzed,
  onDraftSaved,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ProjectCategory>(initialCategory);
  const [requestText, setRequestText] = useState(initialRequest);
  const [targetLanguage, setTargetLanguage] = useState('Same as request');
  const [inputMode, setInputMode] = useState<'client_request' | 'meeting_notes'>('client_request');
  const [loadingMode, setLoadingMode] = useState<'analyze' | 'draft' | null>(null);
  const [savedDraft, setSavedDraft] = useState<FullProject | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showExamples, setShowExamples] = useState(false);

  const { isSupported: speechSupported, isListening, error: speechError, startListening, stopListening } =
    useSpeechToText((transcript) => {
      setRequestText((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
    });

  const handleAnalyze = async () => {
    setError(null);
    if (requestText.trim().length < 3) {
      setError('Please paste or enter a client project request before analyzing.');
      return;
    }

    setLoadingMode('analyze');
    try {
      let projectId = savedDraft?.id;
      if (projectId && savedDraft && savedDraft.original_request === requestText) {
        await api.updateProject(projectId, {
          title: title.trim() || undefined,
          category,
        });
      } else {
        const created = await api.createProject({
          title: title.trim() || undefined,
          category,
          original_request: requestText,
          notes: inputMode === 'meeting_notes' ? 'Captured via Meeting Notes to Brief mode.' : '',
        });
        projectId = created.project.id;
        setSavedDraft(created.project);
      }

      const analyzed = await api.analyzeProject(projectId, {
        preferredCategory: category !== 'Other' ? category : undefined,
        targetBriefLanguage: targetLanguage,
      });
      setSavedDraft(null);
      onProjectCreatedAndAnalyzed(analyzed.project);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'AI analysis could not complete.';
      setError(msg);
    } finally {
      setLoadingMode(null);
    }
  };

  const handleSaveDraft = async () => {
    setError(null);
    if (requestText.trim().length < 3) {
      setError('Please enter at least a few characters before saving a draft.');
      return;
    }
    setLoadingMode('draft');
    try {
      if (savedDraft && savedDraft.original_request === requestText) {
        onDraftSaved(savedDraft);
        return;
      }
      const created = await api.createProject({
        title: title.trim() || 'Draft Project Brief',
        category,
        original_request: requestText,
        notes: inputMode === 'meeting_notes' ? 'Captured via Meeting Notes to Brief mode.' : '',
      });
      setSavedDraft(null);
      onDraftSaved(created.project);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save draft.');
    } finally {
      setLoadingMode(null);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">Create New Brief</h1>
          <p className="text-sm text-slate-600 mt-1">
            Paste the client&apos;s exact message or meeting notes. Incomplete requests are expected—BriefReady surfaces what is missing without inventing details.
          </p>
        </div>

        {/* Mode Switch */}
        <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setInputMode('client_request')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
              inputMode === 'client_request' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Client Message
          </button>
          <button
            type="button"
            onClick={() => setInputMode('meeting_notes')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
              inputMode === 'meeting_notes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Meeting Notes to Brief
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        {/* Optional Pre-fields (Never required!) */}
        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Project Title (optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Auto-detected if left blank"
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Project Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ProjectCategory)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="Other">Auto-detect / Other</option>
              {PROJECT_CATEGORIES.filter((c) => c !== 'Other').map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Brief Output Language
            </label>
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="Same as request">Same as request (Auto-detect)</option>
              <option value="English">English</option>
              <option value="Spanish">Spanish</option>
              <option value="French">French</option>
              <option value="German">German</option>
              <option value="Portuguese">Portuguese</option>
              <option value="Hindi">Hindi</option>
              <option value="Japanese">Japanese</option>
            </select>
          </div>
        </div>

        {/* Main Request Textarea */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label htmlFor="client-request-input" className="text-xs font-medium text-slate-700">
              {inputMode === 'client_request'
                ? 'Original Client Request (preserved verbatim for source traceability)'
                : 'Raw Discovery Call / Meeting Notes'}
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowExamples((v) => !v)}
                className="px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-subtle whitespace-nowrap"
              >
                {showExamples ? 'Hide Examples' : 'Interactive Example Requests'}
              </button>
              <button
                type="button"
                onClick={() => (isListening ? stopListening() : startListening())}
                disabled={!speechSupported && !isListening}
                title={speechSupported ? 'Dictate request via microphone' : 'Browser speech recognition unavailable'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
                  isListening
                    ? 'bg-red-600 text-white'
                    : speechSupported
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                }`}
              >
                {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {isListening ? 'Stop Dictation' : 'Voice-to-Brief'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRequestText('');
                  setError(null);
                }}
                disabled={!requestText}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-40 transition-subtle whitespace-nowrap"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
          </div>

          {showExamples && (
            <div className="mb-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
              <p className="text-xs font-medium text-slate-600 mb-2">
                Optional test inputs (never saved automatically into your workspace unless you analyze or save draft):
              </p>
              <div className="flex flex-wrap gap-2">
                {EXAMPLE_REQUESTS.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setRequestText(ex.text);
                      setCategory(ex.category);
                      setShowExamples(false);
                      setError(null);
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:border-blue-400 hover:text-blue-700 transition-subtle"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <textarea
            id="client-request-input"
            rows={10}
            value={requestText}
            onChange={(e) => setRequestText(e.target.value)}
            placeholder="Paste an email, WhatsApp/Slack message, RFP snippet, or call notes from your client..."
            className="w-full p-4 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-xs text-slate-500">
            <span className="font-mono tabular-nums">
              {requestText.length.toLocaleString()} characters
              <span aria-hidden="true"> · </span>
              {requestText.trim() ? requestText.trim().split(/\s+/).length : 0} words
            </span>
            <span>Pasted client messages are treated as untrusted data and isolated per account.</span>
          </div>
        </div>

        {(error || speechError) && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error || speechError}</span>
            </div>
            {savedDraft && (
              <button
                type="button"
                onClick={() => onDraftSaved(savedDraft)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 text-red-800 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0"
              >
                Open Saved Draft
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-2 border-t border-slate-200">
          <button
            type="button"
            disabled={loadingMode !== null}
            onClick={handleSaveDraft}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-50 transition-subtle whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            {loadingMode === 'draft' ? 'Saving Draft...' : 'Save Draft Before Analysis'}
          </button>

          <button
            type="button"
            disabled={loadingMode !== null}
            onClick={handleAnalyze}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50 transition-subtle whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            {loadingMode === 'analyze' ? 'Analyzing Request...' : 'Analyze Request'}
          </button>
        </div>
      </div>
    </div>
  );
};
