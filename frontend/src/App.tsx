import { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AuthPages } from './pages/AuthPages.tsx';
import { LandingPage, type PublicRoute } from './pages/LandingPage.tsx';
import { WorkspaceApp } from './pages/WorkspaceApp.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';

function AppRouter() {
  const { user, booting } = useAuth();
  const [route, setRoute] = useState<PublicRoute>('landing');
  const [prefillEmail, setPrefillEmail] = useState('');
  const [prefillOtp, setPrefillOtp] = useState('');
  const [prefillInvite, setPrefillInvite] = useState('');

  const navigate = (
    next: PublicRoute,
    opts?: { email?: string; otpPreview?: string; inviteToken?: string }
  ) => {
    if (opts?.email !== undefined) setPrefillEmail(opts.email);
    if (opts?.otpPreview !== undefined) setPrefillOtp(opts.otpPreview);
    if (opts?.inviteToken !== undefined) setPrefillInvite(opts.inviteToken);
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F8F9FB] flex items-center justify-center">
        <div className="text-center">
          <div className="font-display text-xl font-bold text-[#0F172A]">TenantOS</div>
          <p className="mt-2 text-xs text-slate-500">Verifying workspace session...</p>
        </div>
      </div>
    );
  }

  if (user) {
    return <WorkspaceApp />;
  }

  if (route === 'landing') {
    return <LandingPage onNavigate={navigate} />;
  }

  return (
    <AuthPages
      route={route}
      initialEmail={prefillEmail}
      initialOtpPreview={prefillOtp}
      initialInviteToken={prefillInvite}
      onNavigate={navigate}
    />
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ThemeProvider>
  );
}
