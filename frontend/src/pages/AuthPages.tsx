import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, KeyRound, Mail, Shield } from 'lucide-react';
import type { AuthSessionResponse } from '../../../shared/types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiFetch } from '../lib/api.ts';
import type { PublicRoute } from './LandingPage.tsx';
import { ThemeToggle } from '../components/ThemeToggle.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { encodeGovernmentProof } from '../lib/governmentProof.ts';
import { COUNTRIES } from '../lib/countries.ts';

interface AuthPagesProps {
  route: Exclude<PublicRoute, 'landing'>;
  initialEmail?: string;
  initialOtpPreview?: string;
  initialInviteToken?: string;
  onNavigate: (route: PublicRoute, opts?: { email?: string; otpPreview?: string; inviteToken?: string }) => void;
}

export function AuthPages({
  route,
  initialEmail = '',
  initialOtpPreview = '',
  initialInviteToken = '',
  onNavigate,
}: AuthPagesProps) {
  const { setSession } = useAuth();
  const { theme } = useTheme();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Signup state
  const [companyName, setCompanyName] = useState('');
  const [industry, setIndustry] = useState('Software & Cloud');
  const [companySize, setCompanySize] = useState('11-50');
  const [country, setCountry] = useState('United States');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [businessLicense, setBusinessLicense] = useState<File | null>(null);

  // Verify / Reset state
  const [otp, setOtp] = useState(initialOtpPreview || '');
  const [devOtpHint, setDevOtpHint] = useState(initialOtpPreview || '');
  const [resetRequested, setResetRequested] = useState(false);

  // Invite accept state
  const [inviteToken, setInviteToken] = useState(initialInviteToken);
  const [invitePreview, setInvitePreview] = useState<{
    email: string;
    roleName: string;
    invitedByName: string;
    tenantName: string;
  } | null>(null);
  const [jobTitle, setJobTitle] = useState('Software Engineer');
  const [department, setDepartment] = useState('Engineering');
  const [employeeAadhaar, setEmployeeAadhaar] = useState<File | null>(null);

  useEffect(() => {
    setError('');
    setSuccess('');
    if (route !== 'signup') setBusinessLicense(null);
    if (route !== 'accept-invite') setEmployeeAadhaar(null);
    if (initialEmail) setEmail(initialEmail);
    if (initialOtpPreview) {
      setOtp(initialOtpPreview);
      setDevOtpHint(initialOtpPreview);
    }
    if (initialInviteToken) {
      setInviteToken(initialInviteToken);
    }
  }, [route, initialEmail, initialOtpPreview, initialInviteToken]);

  const handleRegisterCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!businessLicense) {
      setError('Upload your company business license to continue.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{
        message: string;
        email: string;
        devOtpPreview?: string;
      }>('/api/auth/register-company', {
        method: 'POST',
        body: {
          companyName,
          industry,
          companySize,
          country,
          fullName,
          email,
          password,
          businessLicense: await encodeGovernmentProof(businessLicense),
        },
      });
      onNavigate('verify', { email: res.email, otpPreview: res.devOtpPreview || '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await apiFetch<AuthSessionResponse | { message: string; verificationPending: true }>('/api/auth/verify-email', {
        method: 'POST',
        body: { email, otp },
      });
      if ('accessToken' in result) {
        setSession(result);
      } else {
        setSuccess(result.message);
        setOtp('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string; devOtpPreview?: string }>('/api/auth/resend-otp', {
        method: 'POST',
        body: { email },
      });
      setSuccess(res.message);
      if (res.devOtpPreview) {
        setDevOtpHint(res.devOtpPreview);
        setOtp(res.devOtpPreview);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend code.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const session = await apiFetch<AuthSessionResponse>('/api/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setSession(session);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_UNVERIFIED') {
        onNavigate('verify', { email: err.data?.email || email });
        return;
      }
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string; devOtpPreview?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: { email },
      });
      setResetRequested(true);
      setSuccess(res.message);
      if (res.devOtpPreview) {
        setDevOtpHint(res.devOtpPreview);
        setOtp(res.devOtpPreview);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: { email, otp, newPassword: password },
      });
      setSuccess(res.message);
      setPassword('');
      setTimeout(() => onNavigate('login', { email }), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleLookupInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{
        email: string;
        roleName: string;
        invitedByName: string;
        tenantName: string;
      }>(`/api/employees/invitations/preview?token=${encodeURIComponent(inviteToken.trim())}`);
      setInvitePreview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired invitation token.');
      setInvitePreview(null);
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!employeeAadhaar) {
      setError('Upload your Aadhaar document to continue.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string; email: string }>('/api/employees/invitations/accept', {
        method: 'POST',
        body: {
          token: inviteToken.trim(),
          fullName,
          jobTitle,
          department,
          password,
          aadhaar: await encodeGovernmentProof(employeeAadhaar),
        },
      });
      setSuccess(res.message);
      setTimeout(() => onNavigate('login', { email: res.email }), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept invitation.');
    } finally {
      setLoading(false);
    }
  };

  const handleClaimSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const session = await apiFetch<AuthSessionResponse>('/api/auth/claim-superadmin', {
        method: 'POST',
        body: { fullName, email, password },
      });
      setSession(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim Super Admin.');
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 text-sm bg-white/90 border border-indigo-100 rounded-xl text-[#111827] placeholder:text-slate-400 shadow-sm shadow-indigo-950/[0.02] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 transition-all';
  const fileInputClass = `${inputClass} file:mr-3 file:rounded-md file:border-0 file:px-3 file:py-1.5 file:text-xs file:font-semibold ${
    theme === 'dark'
      ? 'file:bg-indigo-600 file:text-white hover:file:bg-indigo-500'
      : 'file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100'
  }`;

  return (
    <div
      className={`min-h-screen flex flex-col ${
        theme === 'dark' ? 'bg-[#080d1a] text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <header
        className={`h-16 px-6 lg:px-10 border-b backdrop-blur-xl flex items-center justify-between ${
          theme === 'dark' ? 'border-indigo-400/10 bg-[#080d1a]/85' : 'border-slate-200 bg-white/90'
        }`}
      >
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className={`flex items-center gap-2.5 font-display text-lg font-bold tracking-tight cursor-pointer ${
            theme === 'dark' ? 'text-white' : 'text-[#111827]'
          }`}
        >
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 text-sm text-white shadow-lg shadow-indigo-500/20">T</span>
          TenantOS
        </button>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0F172A] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to overview</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white/95 border border-white rounded-2xl p-7 sm:p-8 shadow-[0_24px_70px_rgba(67,56,202,0.12)] backdrop-blur-xl">
          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}
          {success && (
            <div className="mb-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {/* SIGN UP / COMPANY REGISTRATION */}
          {route === 'signup' && (
            <>
              <div className="mb-6">
                <h1 className="font-display text-2xl font-bold text-[#0F172A]">Register your company</h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  Provisions an isolated tenant workspace, default RBAC roles, and Company Owner access.
                </p>
              </div>
              <form onSubmit={handleRegisterCompany} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Company name</label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. Meridian Cloud Systems"
                    className={inputClass}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Industry</label>
                    <select value={industry} onChange={(e) => setIndustry(e.target.value)} className={inputClass}>
                      <option>Software & Cloud</option>
                      <option>Financial Services</option>
                      <option>Healthcare & Biotech</option>
                      <option>Logistics & Supply Chain</option>
                      <option>Manufacturing</option>
                      <option>Professional Services</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Company size</label>
                    <select value={companySize} onChange={(e) => setCompanySize(e.target.value)} className={inputClass}>
                      <option value="1-10">1–10 employees</option>
                      <option value="11-50">11–50 employees</option>
                      <option value="51-200">51–200 employees</option>
                      <option value="201-1000">201–1,000 employees</option>
                      <option value="1000+">1,000+ employees</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Owner full name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Rivera"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Country</label>
                    <select
                      required
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className={inputClass}
                    >
                      <option value="" disabled>Select a country</option>
                      {COUNTRIES.map((item) => (
                        <option key={item.code} value={item.name}>{item.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Company business license</label>
                  <input
                    type="file"
                    required
                    accept="application/pdf,image/jpeg,image/png"
                    onChange={(e) => setBusinessLicense(e.target.files?.[0] || null)}
                    className={fileInputClass}
                  />
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                    PDF, JPEG, or PNG up to 5 MB. Encrypted for Super Admin review and deleted after the decision.
                  </p>
                  <label className="mt-2 flex items-start gap-2 text-xs text-slate-600">
                    <input type="checkbox" required className="mt-0.5" />
                    <span>I consent to encrypted storage of this license for verification.</span>
                  </label>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Work email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@company.com"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Password (min 8 chars, letters & numbers)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? 'Provisioning workspace...' : 'Create Company Workspace'}
                </button>
              </form>
              <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Already have an account? Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('accept-invite')}
                  className="hover:text-[#0F172A] cursor-pointer"
                >
                  Have an invite token?
                </button>
              </div>
            </>
          )}

          {/* EMAIL OTP VERIFICATION */}
          {route === 'verify' && (
            <>
              <div className="mb-6">
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center mb-4">
                  <Mail className="w-5 h-5 text-[#1D4ED8]" />
                </div>
                <h1 className="font-display text-2xl font-bold text-[#0F172A]">Verify your email</h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  Enter the 6-digit verification code sent to <span className="font-medium text-[#0F172A]">{email || 'your email'}</span>.
                </p>
              </div>

              {devOtpHint && (
                <div className="mb-5 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  <div className="font-medium text-[#0F172A]">Development Email Preview (SMTP not configured)</div>
                  <div className="mt-1">
                    Verification OTP:{' '}
                    <span className="font-mono font-semibold text-[#1D4ED8] tracking-wider">{devOtpHint}</span>
                  </div>
                </div>
              )}

              <form onSubmit={handleVerifyEmail} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Email address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">6-digit OTP code</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    pattern="\d{6}"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className={`${inputClass} font-mono text-lg tracking-[0.25em]`}
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? 'Verifying...' : 'Verify & Activate Workspace'}
                </button>
              </form>

              <div className="mt-5 flex items-center justify-between text-xs text-slate-600">
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={loading || !email}
                  className="font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Resend verification code
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="hover:text-[#0F172A] cursor-pointer"
                >
                  Return to sign in
                </button>
              </div>
            </>
          )}

          {/* LOGIN */}
          {route === 'login' && (
            <>
              <div className="mb-6">
                <h1 className="font-display text-2xl font-bold text-[#0F172A]">Sign in to TenantOS</h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  Access your isolated organization workspace or Super Admin console.
                </p>
              </div>
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Work email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className={inputClass}
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-700">Password</label>
                    <button
                      type="button"
                      onClick={() => onNavigate('forgot', { email })}
                      className="text-xs text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
              <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <button
                  type="button"
                  onClick={() => onNavigate('signup')}
                  className="font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Register a new company
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('accept-invite')}
                  className="hover:text-[#0F172A] cursor-pointer"
                >
                  Accept employee invite
                </button>
              </div>
            </>
          )}

          {/* FORGOT / RESET PASSWORD */}
          {route === 'forgot' && (
            <>
              <div className="mb-6">
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center mb-4">
                  <KeyRound className="w-5 h-5 text-[#1D4ED8]" />
                </div>
                <h1 className="font-display text-2xl font-bold text-[#0F172A]">Reset password</h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  {resetRequested
                    ? 'Enter the 6-digit reset OTP and choose a new strong password.'
                    : 'Request a 6-digit one-time reset code for your account.'}
                </p>
              </div>

              {devOtpHint && resetRequested && (
                <div className="mb-5 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  <div className="font-medium text-[#0F172A]">Development Email Preview</div>
                  <div className="mt-1">
                    Reset OTP: <span className="font-mono font-semibold text-[#1D4ED8]">{devOtpHint}</span>
                  </div>
                </div>
              )}

              {!resetRequested ? (
                <form onSubmit={handleRequestReset} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Account email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
                  >
                    {loading ? 'Sending code...' : 'Send Reset Code'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleCompleteReset} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">6-digit reset OTP</label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      className={`${inputClass} font-mono tracking-[0.2em]`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">New password</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 8 chars, letters & numbers"
                      className={inputClass}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
                  >
                    {loading ? 'Resetting...' : 'Set New Password'}
                  </button>
                </form>
              )}

              <div className="mt-5 text-xs text-slate-600">
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Back to sign in
                </button>
              </div>
            </>
          )}

          {/* ACCEPT EMPLOYEE INVITATION */}
          {route === 'accept-invite' && (
            <>
              <div className="mb-6">
                <h1 className="font-display text-2xl font-bold text-[#0F172A]">Accept employee invitation</h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  Paste the invitation token generated by your organization administrator.
                </p>
              </div>

              {!invitePreview ? (
                <form onSubmit={handleLookupInvite} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Invitation token</label>
                    <input
                      type="text"
                      required
                      value={inviteToken}
                      onChange={(e) => setInviteToken(e.target.value)}
                      placeholder="Paste 48-character hex token"
                      className={`${inputClass} font-mono text-xs`}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
                  >
                    {loading ? 'Validating token...' : 'Validate Invitation'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleAcceptInvite} className="space-y-4">
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div className="font-semibold text-[#0F172A]">{invitePreview.tenantName}</div>
                    <div className="text-slate-600">
                      Invited as <span className="font-medium text-[#0F172A]">{invitePreview.roleName}</span> by{' '}
                      {invitePreview.invitedByName}
                    </div>
                    <div className="font-mono text-slate-500">{invitePreview.email}</div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Your full name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Jordan Patel"
                      className={inputClass}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">Job title</label>
                      <input
                        type="text"
                        required
                        value={jobTitle}
                        onChange={(e) => setJobTitle(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">Department</label>
                      <input
                        type="text"
                        required
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Aadhaar document</label>
                    <input
                      type="file"
                      required
                      accept="application/pdf,image/jpeg,image/png"
                      onChange={(e) => setEmployeeAadhaar(e.target.files?.[0] || null)}
                      className={fileInputClass}
                    />
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                      PDF, JPEG, or PNG up to 5 MB. Encrypted for your company owner and deleted after the decision.
                    </p>
                    <label className="mt-2 flex items-start gap-2 text-xs text-slate-600">
                      <input type="checkbox" required className="mt-0.5" />
                      <span>I consent to encrypted storage of this Aadhaar document for verification.</span>
                    </label>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Set account password</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 8 chars, letters & numbers"
                      className={inputClass}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
                  >
                    {loading ? 'Joining workspace...' : `Join ${invitePreview.tenantName}`}
                  </button>
                </form>
              )}

              <div className="mt-5 text-xs text-slate-600">
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Return to sign in
                </button>
              </div>
            </>
          )}

          {/* FIRST-RUN SUPER ADMIN CLAIM */}
          {route === 'claim-superadmin' && (
            <>
              <div className="mb-6">
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center mb-4">
                  <Shield className="w-5 h-5 text-[#1D4ED8]" />
                </div>
                <h1 className="font-display text-2xl font-bold text-[#0F172A]">First-Run Super Admin Setup</h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  Claim the platform-level Super Admin account with your own credentials. This one-time bootstrap
                  route locks permanently once claimed.
                </p>
              </div>
              <form onSubmit={handleClaimSuperAdmin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Administrator name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Platform Architect"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Super Admin email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@tenantos.io"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Strong password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 chars, letters & numbers"
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F172A] hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  {loading ? 'Provisioning Super Admin...' : 'Claim Super Admin Console'}
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
