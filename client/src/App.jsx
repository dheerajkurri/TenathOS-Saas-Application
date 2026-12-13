import { useState } from "react";
import LandingPage from "./pages/LandingPage";
import AuthPage from "./pages/AuthPage";
import Dashboard from "./pages/Dashboard";

export default function App() {
  const [page, setPage] = useState("landing");

  if (page === "dashboard") {
    return <Dashboard onLogout={() => setPage("landing")} />;
  }

  if (page === "auth") {
    return <AuthPage onSuccess={() => setPage("dashboard")} />;
  }

  return <LandingPage onGetStarted={() => setPage("auth")} />;
}