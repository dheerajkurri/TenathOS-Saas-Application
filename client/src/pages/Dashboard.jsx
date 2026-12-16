import "./Dashboard.css";

export default function Dashboard({ onLogout, user }) {
  const initials = user.fullName
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <main className="dashboard">
      <aside className="dashboard-sidebar">
        <a className="dashboard-brand" href="/">
          <span className="dashboard-brand-mark">T</span>
          TenantOS
        </a>

        <nav className="dashboard-nav" aria-label="Main navigation">
          <a className="dashboard-nav-link active" href="#overview">
            <span>⌂</span> Overview
          </a>
          <a className="dashboard-nav-link" href="#users">
            <span>♙</span> Users
          </a>
          <a className="dashboard-nav-link" href="#organizations">
            <span>▦</span> Organizations
          </a>
          <a className="dashboard-nav-link" href="#settings">
            <span>⚙</span> Settings
          </a>
        </nav>

        <button className="dashboard-logout" type="button" onClick={onLogout}>
          ↪ Sign out
        </button>
      </aside>

      <section className="dashboard-main" id="overview">
        <header className="dashboard-header">
          <div>
            <p className="dashboard-eyebrow">WORKSPACE OVERVIEW</p>
            <h1>Welcome back, {user.fullName}</h1>
            <p className="dashboard-subtitle">
              Here’s what’s happening with your organization today.
            </p>
          </div>

          <div className="dashboard-profile" aria-label={`Signed in as ${user.fullName}`}>
            <span className="dashboard-avatar">{initials}</span>
            <div>
              <strong>{user.fullName}</strong>
              <span>{user.role === "admin" ? "Administrator" : "Member"}</span>
            </div>
          </div>
        </header>

        <div className="dashboard-cards">
          <article className="dashboard-card">
            <span className="dashboard-card-icon blue">♙</span>
            <p>Total users</p>
            <strong>24</strong>
            <span className="dashboard-card-note">In your organization</span>
          </article>

          <article className="dashboard-card">
            <span className="dashboard-card-icon green">▦</span>
            <p>Active teams</p>
            <strong>6</strong>
            <span className="dashboard-card-note">Across your workspace</span>
          </article>

          <article className="dashboard-card">
            <span className="dashboard-card-icon violet">✓</span>
            <p>Pending invitations</p>
            <strong>3</strong>
            <span className="dashboard-card-note">Awaiting a response</span>
          </article>

          <article className="dashboard-card">
            <span className="dashboard-card-icon orange">⚡</span>
            <p>Plan usage</p>
            <strong>78%</strong>
            <span className="dashboard-card-note">Of your user allowance</span>
          </article>
        </div>

        <section className="dashboard-panel" id="users">
          <div className="dashboard-panel-heading">
            <div>
              <h2>Recent users</h2>
              <p>People in your organization</p>
            </div>
            <button className="dashboard-secondary-button" type="button">
              View all
            </button>
          </div>

          <div className="dashboard-table-wrap">
            <table className="dashboard-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Joined</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><span className="table-avatar teal">JD</span> Jordan Davis</td>
                  <td>Admin</td>
                  <td><span className="status-badge">Active</span></td>
                  <td>Dec 10, 2026</td>
                </tr>
                <tr>
                  <td><span className="table-avatar pink">SK</span> Sam Kim</td>
                  <td>Member</td>
                  <td><span className="status-badge">Active</span></td>
                  <td>Dec 08, 2026</td>
                </tr>
                <tr>
                  <td><span className="table-avatar yellow">RP</span> Riley Patel</td>
                  <td>Member</td>
                  <td><span className="status-badge pending">Invited</span></td>
                  <td>Dec 07, 2026</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="dashboard-panel organization-panel" id="organizations">
          <div>
            <h2>Organization</h2>
            <p>Manage your workspace information and preferences.</p>
          </div>
          <a href="#settings">Manage organization →</a>
        </section>
      </section>
    </main>
  );
}