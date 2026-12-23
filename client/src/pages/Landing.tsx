import { Link } from 'react-router-dom';
import { ArrowRight, AudioLines, Camera, Code2, ListChecks, LockKeyhole, MessageSquareText, PencilRuler } from 'lucide-react';
import { LightStreaks, Sparkle, Wordmark } from '../components/Brand';
import { ThemeToggle } from '../components/ThemeToggle';

// Public landing page for signed-out visitors: a black hero with blue light streaks, then what the app does.

const FEATURES = [
  { icon: MessageSquareText, title: 'Interviews that follow up', text: 'Pick a role and level. The interviewer asks follow-up questions based on what you actually said, just like a real panel.' },
  { icon: AudioLines, title: 'Answer out loud', text: 'Speak your answers like a real interview. They are transcribed so you can read back what you said.' },
  { icon: Camera, title: 'Camera coaching', text: 'Framing and eye-contact nudges, with an alert if you leave the frame or another face or phone appears.' },
  { icon: Code2, title: 'Coding practice', text: 'Solve problems in a real editor and check your solution against tests.' },
  { icon: PencilRuler, title: 'System design', text: 'Sketch an architecture on a whiteboard and talk through the trade-offs.' },
  { icon: ListChecks, title: 'Feedback you can act on', text: 'Scores tied to clear criteria, quotes from your own answer, and a stronger version to learn from.' },
];

// Decorative example for the feedback card (not real data).
const SAMPLE_CRITERIA = [['Structure', 82], ['Evidence', 64], ['Clarity', 91]] as const;

const STEPS = [
  { title: 'Choose your interview', text: 'Role, level, interview type and how long you want to practise.' },
  { title: 'Answer like it is real', text: 'Type or speak. Take your time, or practise against the clock.' },
  { title: 'Review and go again', text: 'See what worked, what to fix, and track how you improve over time.' },
];

export function Landing() {
  return <div className="landing">
    <section className="landing-hero" aria-labelledby="landing-title">
      <LightStreaks id="hero-streak" className="light-streaks landing-streaks"/>
      <header className="landing-nav">
        <Link to="/" className="landing-logo" aria-label="InterviewIQ home"><Wordmark/></Link>
        <nav aria-label="Page sections" className="landing-links"><a href="#features">Features</a><a href="#how-it-works">How it works</a><a href="#privacy">Privacy</a></nav>
        <div className="landing-nav-actions"><ThemeToggle/><Link to="/login" className="landing-signin">Sign in</Link><Link to="/register" className="landing-button small">Get started <ArrowRight size={14}/></Link></div>
      </header>
      <div className="landing-hero-copy">
        <p className="landing-kicker">AI interview coach. Built for your next offer.</p>
        <h1 id="landing-title"><span className="landing-nowrap">Walk In Prepared.<Sparkle className="landing-title-spark"/></span> <br/><span className="landing-nowrap">Walk Out Confident.</span></h1>
        <p className="landing-lead">Mock interviews with an AI interviewer that listens, asks follow-ups and shows you exactly what to improve.</p>
        <div className="landing-actions"><Link to="/register" className="landing-button">Start practising</Link><Link to="/login" className="landing-text-link">I have an account <ArrowRight size={15}/></Link></div>
      </div>
      <div className="landing-hero-foot">
        <p><LockKeyhole size={14}/> Free to start. Your answers are visible only in your own account.</p>
        <p className="landing-hero-tracks">Behavioural, technical, coding and system design in one place</p>
      </div>
    </section>

    <section id="features" className="landing-section" aria-labelledby="features-title">
      <p className="landing-kicker">What you can practise</p>
      <h2 id="features-title">Everything a real interview asks of you</h2>
      <div className="feature-grid">
        {FEATURES.map(({ icon: Icon, title, text }, i) => {
          const wide = i === 0 || i === FEATURES.length - 1;
          return <article key={title} className={`feature-card${wide ? ' feature-card-wide' : ''}`}>
            {i === 0 && <LightStreaks id="feature-streak" className="feature-card-art"/>}
            <span className="feature-index" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
            <span className="feature-icon"><Icon size={20}/></span>
            <div className="feature-body">
              <h3>{title}</h3><p>{text}</p>
              {i === FEATURES.length - 1 && <div className="feature-meter" aria-hidden="true">
                {SAMPLE_CRITERIA.map(([name, value]) => <div key={name}><span>{name}</span><i><b style={{ width: `${value}%` }}/></i><em>{value}</em></div>)}
              </div>}
            </div>
          </article>;
        })}
      </div>
    </section>

    <section id="how-it-works" className="landing-section" aria-labelledby="how-title">
      <p className="landing-kicker">How it works</p>
      <h2 id="how-title">Three steps, as often as you like</h2>
      <ol className="landing-steps">
        {STEPS.map((s, i) => <li key={s.title}><span className="landing-step-number">{String(i + 1).padStart(2, '0')}</span><h3>{s.title}</h3><p>{s.text}</p></li>)}
      </ol>
    </section>

    <section id="privacy" className="landing-section landing-privacy" aria-labelledby="privacy-title">
      <div><p className="landing-kicker">Privacy</p>
        <h2 id="privacy-title">Your practice stays yours</h2>
        <p>Your answers and feedback are visible only in your own account. You can download your data or delete your account at any time from Account settings.</p></div>
      <div className="landing-cta"><LightStreaks id="cta-streak" className="landing-cta-art"/><h3>Ready for your next interview?</h3><Link to="/register" className="landing-button">Create a free account <ArrowRight size={15}/></Link></div>
    </section>

    <footer className="landing-footer"><Wordmark/><nav aria-label="Account"><Link to="/login">Sign in</Link><Link to="/register">Create account</Link></nav></footer>
  </div>;
}
