import "./LandingPage.css";

export default function LandingPage({ onGetStarted }) {
  return (
    <main className="landing">
      <nav className="navbar">
        <a className="brand" href="/" aria-label="Nova home">
          Nova<span>.</span>
        </a>

        <div className="nav-links">
          <a href="#features">Features</a>
          <a href="#about">About</a>
          <a href="#contact">Contact</a>
        </div>

        <button
          className="nav-button"
          type="button"
          onClick={onGetStarted}
        >
          Get started
        </button>
      </nav>

      <section className="hero" id="about">
        <div className="hero-content">
          <p className="eyebrow">A better way to move forward</p>
          <h1>
            Make room for
            <br />
            what’s <span>next.</span>
          </h1>
          <p className="hero-description">
            Bring your ideas to life with simple tools designed to help you
            focus, create, and grow.
          </p>

          <div className="hero-actions">
            <button
              className="button button-primary"
              type="button"
              onClick={onGetStarted}
            >
              Get started <span aria-hidden="true">→</span>
            </button>
            <a className="button button-secondary" href="#features">
              Explore features
            </a>
          </div>

          <div className="social-proof">
            <div className="avatars" aria-hidden="true">
              <span>A</span>
              <span>M</span>
              <span>J</span>
            </div>
            <p>
              <strong>2,000+</strong> people are building with Nova
            </p>
          </div>
        </div>

        <div className="hero-art" aria-label="Abstract colorful shapes">
          <div className="art-circle" />
          <div className="art-card">
            <span className="art-card-icon">✦</span>
            <p>
              Big ideas
              <br />
              start here.
            </p>
            <span className="art-card-caption">YOUR NEXT CHAPTER</span>
          </div>
          <span className="art-sparkle sparkle-one">✳</span>
          <span className="art-sparkle sparkle-two">✦</span>
          <span className="art-dot" />
        </div>
      </section>

      <section className="features" id="features">
        <p className="eyebrow">Everything in one place</p>
        <h2>Built for your next big thing.</h2>

        <div className="feature-grid">
          <article className="feature-card">
            <span className="feature-icon">✧</span>
            <h3>Find your focus</h3>
            <p>
              Keep your priorities clear and make meaningful progress every
              day.
            </p>
          </article>

          <article className="feature-card">
            <span className="feature-icon">↗</span>
            <h3>Make it happen</h3>
            <p>
              Turn the ideas in your head into work you’re proud to share.
            </p>
          </article>

          <article className="feature-card">
            <span className="feature-icon">◎</span>
            <h3>Grow with ease</h3>
            <p>
              Build momentum at your own pace, with everything you need close
              by.
            </p>
          </article>
        </div>
      </section>

      <footer id="contact">
        <a className="brand" href="/" aria-label="Nova home">
          Nova<span>.</span>
        </a>
        <p>Make space for what’s next.</p>
        <a href="mailto:hello@example.com">Say hello →</a>
      </footer>
    </main>
  );
}