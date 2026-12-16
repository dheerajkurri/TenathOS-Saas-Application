import { useState } from "react";
import "./AuthPage.css";

const apiBaseUrl = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export default function AuthPage({ onSuccess }) {
  const [mode, setMode] = useState("login");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isLogin = mode === "login";

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const requestBody = {
      email: formData.get("email"),
      password: formData.get("password"),
      ...(isLogin
        ? {}
        : {
            fullName: formData.get("fullName"),
            organizationName: formData.get("organizationName"),
          }),
    };

    try {
      const response = await fetch(
        `${apiBaseUrl}/auth/${isLogin ? "login" : "register"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        }
      );
      const result = await response.json();

      if (!response.ok) {
        setMessage(result.message || "Unable to authenticate. Please try again.");
        return;
      }

      if (!result.token || !result.user) {
        setMessage("The API returned an incomplete authentication response.");
        return;
      }

      const profileResponse = await fetch(`${apiBaseUrl}/auth/me`, {
        headers: { Authorization: `Bearer ${result.token}` },
      });
      const profile = await profileResponse.json();

      if (!profileResponse.ok || !profile.user) {
        setMessage(profile.message || "Unable to load the authenticated profile.");
        return;
      }

      onSuccess({ token: result.token, user: profile.user });
    } catch {
      setMessage("Unable to reach the TenantOS API. Check the backend connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode);
    setMessage("");
  }

  return (
    <main className="auth-page">
      <section className="auth-showcase" aria-label="TenantOS introduction">
        <a className="brand" href="/" aria-label="TenantOS home">
          <span className="brand-mark">T</span>
          <span>TenantOS</span>
        </a>

        <div className="showcase-content">
          <span className="eyebrow">ONE PLATFORM. MULTIPLE ORGANIZATIONS.</span>
          <h1>Everything your teams need, in one secure place.</h1>
          <p>
            Manage your organization, people, and work with a platform built for
            modern multi-tenant teams.
          </p>

          <div className="showcase-card">
            <div className="avatar-stack" aria-hidden="true">
              <span>AM</span>
              <span>JD</span>
              <span>RK</span>
              <span>+</span>
            </div>
            <div>
              <strong>Work better together</strong>
              <p>One workspace for every team.</p>
            </div>
          </div>
        </div>

        <p className="showcase-footer">
          Secure access for every organization.
        </p>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="mobile-brand">
            <span className="brand-mark">T</span>
            <span>TenantOS</span>
          </div>

          <div className="auth-heading">
            <span className="eyebrow">
              {isLogin ? "WELCOME BACK" : "GET STARTED"}
            </span>
            <h2>{isLogin ? "Sign in to your account" : "Create your account"}</h2>
            <p>
              {isLogin
                ? "Enter your details to access your workspace."
                : "Set up your account to get started with TenantOS."}
            </p>
          </div>

          <div className="auth-tabs" role="tablist" aria-label="Account access">
            <button
              className={isLogin ? "auth-tab active" : "auth-tab"}
              type="button"
              role="tab"
              aria-selected={isLogin}
              onClick={() => changeMode("login")}
            >
              Sign in
            </button>
            <button
              className={!isLogin ? "auth-tab active" : "auth-tab"}
              type="button"
              role="tab"
              aria-selected={!isLogin}
              onClick={() => changeMode("register")}
            >
              Create account
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {!isLogin && (
              <>
                <label htmlFor="fullName">Full name</label>
                <input
                  id="fullName"
                  name="fullName"
                  type="text"
                  placeholder="Jane Smith"
                  autoComplete="name"
                  required
                />

                <label htmlFor="organization">Organization name</label>
                <input
                  id="organization"
                  name="organizationName"
                  type="text"
                  placeholder="Acme Inc."
                  autoComplete="organization"
                  required
                />
              </>
            )}

            <label htmlFor="email">Work email</label>
            <input
              id="email"
              name="email"
              type="email"
              placeholder="you@company.com"
              autoComplete="email"
              required
            />

            <div className="password-label-row">
              <label htmlFor="password">Password</label>
              {isLogin && (
                <a className="text-link" href="/forgot-password">
                  Forgot password?
                </a>
              )}
            </div>

            <div className="password-input-wrap">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                placeholder={isLogin ? "Enter your password" : "At least 8 characters"}
                autoComplete={isLogin ? "current-password" : "new-password"}
                minLength={8}
                required
              />
              <button
                className="show-password"
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>

            {!isLogin && (
              <label className="checkbox-label">
                <input type="checkbox" required />
                <span>
                  I agree to the <a href="/terms">Terms of Service</a> and{" "}
                  <a href="/privacy">Privacy Policy</a>.
                </span>
              </label>
            )}

            <button className="submit-button" type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Please wait..." : isLogin ? "Sign in" : "Create account"}
              <span aria-hidden="true">→</span>
            </button>

            {message && (
              <p className="form-message error" role="alert">
                {message}
              </p>
            )}
          </form>

          <p className="auth-switch">
            {isLogin ? "Don't have an account?" : "Already have an account?"}{" "}
            <button
              type="button"
              className="text-link switch-button"
              onClick={() => changeMode(isLogin ? "register" : "login")}
            >
              {isLogin ? "Create one" : "Sign in"}
            </button>
          </p>

          <p className="security-note">
            <span aria-hidden="true">◆</span> Your data is protected with
            enterprise-grade security.
          </p>
        </div>
      </section>
    </main>
  );
}