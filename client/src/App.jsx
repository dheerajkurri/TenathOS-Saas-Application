import { useState } from "react";
import LandingPage from "./pages/LandingPage";
import AuthPage from "./pages/AuthPage";

function App() {
  const [showAuth, setShowAuth] = useState(false);

  return showAuth ? (
    <AuthPage />
  ) : (
    <LandingPage onGetStarted={() => setShowAuth(true)} />
  );
}

export default App;