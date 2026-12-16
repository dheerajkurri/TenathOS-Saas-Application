import "./LandingPage.css";

const loginOptions = [
  {
    icon: "A",
    title: "Company Login",
    description: "Admin and team workspace",
    className: "company",
  },
  {
    icon: "E",
    title: "Employee Login",
    description: "Accept invite or sign in",
    className: "employee",
  },
  {
    icon: "S",
    title: "Super Admin",
    description: "Platform administration",
    className: "admin",
  },
];

function TenantBox({ className, label }) {
  return (
    <div className={`tenant-box ${className}`}>
      <div className="tenant-box-top" />
      <div className="tenant-box-side">
        <span>{label}</span>
      </div>
      <div className="tenant-box-data" />
      <div className="tenant-box-base" />
    </div>
  );
}

export default function LandingPage({ onGetStarted = () => {} }) {
  return (
    <main className="tenant-landing">
      <nav className="tenant-nav">
        <a className="tenant-brand" href="#top" aria-label="TenantOS home">
          <span className="tenant-brand-icon">T</span>
          <span>TenantOS</span>
        </a>

        <div className="tenant-nav-links">
          <a href="#architecture">Architecture</a>
          <a href="#capabilities">Capabilities</a>
          <a href="#plans">Plans</a>
          <a href="#security">Security</a>
        </div>

        <button
          className="launch-button"
          type="button"
          onClick={onGetStarted}
        >
          Launch Workspace
          <span aria-hidden="true">→</span>
        </button>
      </nav>

      <section className="tenant-hero" id="top">
        <div className="tenant-hero-copy">
          <p className="tenant-eyebrow">
            Multi-Tenant B2B Infrastructure · MongoDB · Socket.IO
          </p>

          <h1>
            Isolated B2B
            <br />
            workspaces built
            <br />
            for strict tenant
            <br />
            governance.
          </h1>

          <p className="tenant-intro">
            TenantOS gives every organization its own scoped data boundary,
            configurable role-based access control, encrypted session rotation,
            and live Socket.IO event streams on a unified backend.
          </p>

          <div className="login-options">
            {loginOptions.map((option) => (
              <button
                className={`login-option ${option.className}`}
                key={option.title}
                type="button"
                onClick={onGetStarted}
              >
                <span className="login-option-icon">{option.icon}</span>
                <span className="login-option-title">{option.title}</span>
                <span className="login-option-description">
                  {option.description}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div
          className="architecture-card"
          id="architecture"
          aria-label="Illustration of isolated tenant workspaces"
        >
          <div className="architecture-status">
            <span className="status-dot" />
            <span>US-east-1</span>
            <span className="status-separator">·</span>
            <span>Enterprise · 412 seats</span>
            <span className="tenant-id">tenantId: 67a1...c981</span>
          </div>

          <div className="architecture-scene">
            <div className="scene-grid" />
            <div className="scene-ring" />
            <div className="scene-core">
              <span />
            </div>
            <TenantBox className="box-orange" label="Tenant A" />
            <TenantBox className="box-blue" label="Tenant B" />
            <TenantBox className="box-teal" label="Tenant C" />
            <TenantBox className="box-purple" label="Tenant data" />
            <div className="scene-connector connector-left" />
            <div className="scene-connector connector-right" />
          </div>

          <div className="architecture-controls">
            <div className="control-tabs">
              <button className="selected" type="button">Overview</button>
              <button type="button">Isolation Vault</button>
              <button type="button">Exploded Stack</button>
            </div>
            <div className="control-footer">
              <span className="control-label">◉ &nbsp; Tenants</span>
              <input
                aria-label="Tenant illustration control"
                type="range"
                min="1"
                max="5"
                defaultValue="3"
              />
              <button type="button" className="reset-button">
                ↻ &nbsp; Reset
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="tenant-extra" id="capabilities">
        <p className="tenant-eyebrow">BUILT FOR ORGANIZATIONS</p>
        <h2>One platform. Separate workspaces.</h2>
        <p>
          Give each organization a controlled workspace with clear roles,
          protected data, and the tools to manage its team.
        </p>
      </section>

      <footer className="tenant-footer" id="security">
        <a className="tenant-brand" href="#top">
          <span className="tenant-brand-icon">T</span>
          <span>TenantOS</span>
        </a>
        <span id="plans">Secure workspaces for every organization.</span>
        <button type="button" onClick={onGetStarted}>
          Get started →
        </button>
      </footer>
    </main>
  );
}