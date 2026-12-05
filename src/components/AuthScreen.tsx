import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Copy, KeyRound, ShieldCheck } from 'lucide-react';
import { api, ApiError, setInMemoryToken } from '../api/client';
import type { UserProfile } from '../types/briefready';

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile) => void;
}

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('Freelancer');
  const [company, setCompany] = useState('');
  const [tokenOrCode, setTokenOrCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [recoveryCodeBanner, setRecoveryCodeBanner] = useState<{
    code: string;
    user: UserProfile;
  } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.login({ email, password });
        setInMemoryToken(res.token);
        onAuthenticated(res.user);
      } else if (mode === 'register') {
        const res = await api.register({ email, name, password, role, company });
        setInMemoryToken(res.token);
        setRecoveryCodeBanner({ code: res.recoveryCode, user: res.user });
      } else if (mode === 'forgot') {
        const res = await api.forgotPassword(email);
        setInfo(res.message);
        setMode('reset');
      } else if (mode === 'reset') {
        await api.resetPassword({ email, tokenOrRecoveryCode: tokenOrCode, newPassword });
        setInfo('Password updated successfully. You can now sign in.');
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (recoveryCodeBanner) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-slate-900">Save Your Account Recovery Code</h1>
              <p className="text-sm text-slate-500">Shown once for offline password recovery</p>
            </div>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            Store this recovery code in a secure password manager. You can use it to reset your password if you ever lose access.
          </p>

          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 mb-6">
            <code className="font-mono text-base font-semibold text-slate-900 tracking-wide">
              {recoveryCodeBanner.code}
            </code>
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(recoveryCodeBanner.code)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-subtle whitespace-nowrap shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy
            </button>
          </div>

          <button
            type="button"
            onClick={() => onAuthenticated(recoveryCodeBanner.user)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-xl hover:bg-slate-800 transition-subtle"
          >
            Continue to BriefReady Workspace
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] grid lg:grid-cols-12">
      {/* Left Brand & Clarity Promise Panel */}
      <div className="hidden lg:flex lg:col-span-6 bg-white border-r border-slate-200 flex-col justify-between p-12">
        <div>
          <div className="flex items-center gap-2.5 mb-10">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-display font-bold text-sm">
              BR
            </div>
            <span className="font-display text-lg font-bold text-slate-900 tracking-tight">BriefReady</span>
          </div>

          <h1 className="font-display text-3xl font-bold text-slate-900 leading-tight max-w-lg mb-4">
            Before you build anything, make sure everyone agrees on what is being built.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-lg mb-8">
            Transform vague client messages into evidence-backed requirements, clear clarification questions, and human-approved project briefs without inventing assumptions.
          </p>

          <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 mb-8">
            {!imgFailed ? (
              <img
                src="/src/assets/images/auth_clarity_blueprint_1796497447730.jpg"
                alt="Structured project specification layers on clean architectural grid"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-64 object-cover"
              />
            ) : (
              <div className="w-full h-64 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-50 to-blue-50">
                <ShieldCheck className="w-10 h-10 text-blue-600 mb-3" />
                <p className="text-sm font-medium text-slate-800">Source-Traceable Requirement Architecture</p>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-6 pt-6 border-t border-slate-200">
          <div>
            <p className="text-sm font-semibold text-slate-900">Source Traceability</p>
            <p className="text-xs text-slate-500 mt-1">Every confirmed item links directly to client wording.</p>
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900">Assumption Firewall</p>
            <p className="text-xs text-slate-500 mt-1">Prevents unstated features, costs, or dates from entering scope.</p>
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900">ScopeGuard AI</p>
            <p className="text-xs text-slate-500 mt-1">Surfaces contradictions, ambiguity, and revision risks early.</p>
          </div>
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8">
          <div className="lg:hidden flex items-center gap-2.5 mb-6">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-display font-bold text-sm">
              BR
            </div>
            <span className="font-display text-lg font-bold text-slate-900">BriefReady</span>
          </div>

          <h2 className="font-display text-2xl font-bold text-slate-900 mb-1">
            {mode === 'login' && 'Sign in to your workspace'}
            {mode === 'register' && 'Create your BriefReady account'}
            {mode === 'forgot' && 'Recover account access'}
            {mode === 'reset' && 'Set a new password'}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            {mode === 'login' && 'Access your saved client briefs, clarifications, and scope reviews.'}
            {mode === 'register' && 'Isolated workspace with private project storage and exports.'}
            {mode === 'forgot' && 'Request a password reset or use your saved recovery code.'}
            {mode === 'reset' && 'Enter your email, reset token or recovery code, and a new password.'}
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-700 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{info}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    >
                      <option>Freelancer</option>
                      <option>Agency Lead</option>
                      <option>Product Manager</option>
                      <option>Project Manager</option>
                      <option>Developer</option>
                      <option>UI/UX Designer</option>
                      <option>Consultant</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Studio / Team (optional)</label>
                    <input
                      type="text"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="Northlight Studio"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.com"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            {(mode === 'login' || mode === 'register') && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700">Password</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setInfo(null);
                        setMode('forgot');
                      }}
                      className="text-xs text-blue-600 hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            )}

            {mode === 'reset' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Reset Token or Recovery Code
                  </label>
                  <input
                    type="text"
                    required
                    value={tokenOrCode}
                    onChange={(e) => setTokenOrCode(e.target.value)}
                    placeholder="BR-XXXXXXXXXXXX"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">New Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-slate-900 text-white text-sm font-medium rounded-xl hover:bg-slate-800 disabled:opacity-50 transition-subtle"
            >
              {loading
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                    ? 'Create Account'
                    : mode === 'forgot'
                      ? 'Continue to Reset'
                      : 'Update Password'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            {mode === 'login' ? (
              <>
                <span>New to BriefReady?</span>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfo(null);
                    setMode('register');
                  }}
                  className="font-medium text-blue-600 hover:underline"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                <span>Already have an account?</span>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfo(null);
                    setMode('login');
                  }}
                  className="font-medium text-blue-600 hover:underline"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
