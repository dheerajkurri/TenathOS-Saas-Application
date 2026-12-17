import { useState } from "react";
import LandingPage from "./pages/LandingPage";
import AuthPage from "./pages/AuthPage";
import Dashboard from "./pages/Dashboard";

export default function App() {
  const [page, setPage] = useState("landing");
  const [session, setSession] = useState(null);

  if (session) {
    return (
      <Dashboard
        user={session.user}
        token={session.token}
        onUserUpdate={(updatedUser) =>
          setSession((currentSession) =>
            currentSession ? { ...currentSession, user: updatedUser } : currentSession
          )
        }
        onLogout={() => {
          setSession(null);
          setPage("landing");
        }}
      />
    );
  }

  if (page === "auth") {
    return (
      <AuthPage
        onSuccess={(nextSession) => {
          setSession(nextSession);
          setPage("dashboard");
        }}
      />
    );
  }

  return <LandingPage onGetStarted={() => setPage("auth")} />;
}