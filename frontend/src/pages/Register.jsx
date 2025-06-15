import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [loading, setLoading] = useState(false);

  function validate() {
    const e = {};
    if (!form.name.trim()) e.name = 'Name is required';
    else if (form.name.trim().length < 2) e.name = 'Name must be at least 2 characters';
    if (!form.email.trim()) e.email = 'Email is required';
    else if (!/\S+@\S+\.\S+/.test(form.email)) e.email = 'Enter a valid email address';
    if (!form.password) e.password = 'Password is required';
    else if (form.password.length < 6) e.password = 'Password must be at least 6 characters';
    if (!form.confirm) e.confirm = 'Please confirm your password';
    else if (form.confirm !== form.password) e.confirm = 'Passwords do not match';
    return e;
  }

  function handleChange(e) {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    setErrors((er) => ({ ...er, [e.target.name]: '' }));
    setApiError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    setLoading(true);
    try {
      await register(form.name.trim(), form.email.trim(), form.password);
      navigate('/dashboard');
    } catch (err) {
      setApiError(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  const passwordStrength = () => {
    const p = form.password;
    if (!p) return null;
    let score = 0;
    if (p.length >= 8) score++;
    if (/[A-Z]/.test(p)) score++;
    if (/[0-9]/.test(p)) score++;
    if (/[^A-Za-z0-9]/.test(p)) score++;
    if (score <= 1) return { label: 'Weak', color: 'var(--color-error)', width: '25%' };
    if (score === 2) return { label: 'Fair', color: 'var(--color-warning)', width: '50%' };
    if (score === 3) return { label: 'Good', color: 'var(--color-accent)', width: '75%' };
    return { label: 'Strong', color: 'var(--color-success)', width: '100%' };
  };

  const strength = passwordStrength();

  return (
    <div className="auth-layout">
      {/* Hero Side */}
      <div className="auth-hero">
        <div className="auth-hero-content">
          <div className="auth-logo">
            <div className="auth-logo-icon">💸</div>
            <span className="auth-logo-text">SplitSense</span>
          </div>

          <h1 style={{ fontSize: '2.8rem', fontWeight: 900, lineHeight: 1.15, marginBottom: '1rem' }}>
            Start splitting{' '}
            <span className="text-gradient">smarter today</span>
          </h1>

          <p style={{ fontSize: '1.1rem', color: 'var(--color-text-muted)', maxWidth: 420, marginBottom: '2.5rem' }}>
            Join thousands of flatmates and friends who manage their shared expenses with SplitSense. Free forever.
          </p>

          <div className="auth-features">
            {[
              { icon: '🔒', title: 'Secure & Private', desc: 'Your data is encrypted and never shared' },
              { icon: '🚀', title: 'Set up in seconds', desc: 'Create a group and add expenses immediately' },
              { icon: '📱', title: 'Works everywhere', desc: 'Access from any device, any browser' },
              { icon: '🤝', title: 'Invite your crew', desc: 'Add flatmates and split costs effortlessly' },
            ].map((f) => (
              <div className="auth-feature-item" key={f.title}>
                <div className="auth-feature-icon">{f.icon}</div>
                <div className="auth-feature-text">
                  <h4>{f.title}</h4>
                  <p>{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Form Side */}
      <div className="auth-form-side">
        <div className="auth-form-box" style={{ animation: 'slideUp 0.4s ease' }}>
          <div style={{ marginBottom: '2rem' }}>
            <h2 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: '0.5rem' }}>Create account</h2>
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
              Get started with SplitSense for free
            </p>
          </div>

          {apiError && (
            <div className="alert alert-error" style={{ marginBottom: '1.25rem' }}>
              <span>⚠</span>
              <span>{apiError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="form-group">
              <label className="label" htmlFor="name">Full Name</label>
              <input
                id="name"
                name="name"
                type="text"
                className={`input${errors.name ? ' input-error' : ''}`}
                placeholder="Aisha Sharma"
                value={form.name}
                onChange={handleChange}
                autoComplete="name"
              />
              {errors.name && <span className="error-text">{errors.name}</span>}
            </div>

            <div className="form-group">
              <label className="label" htmlFor="email">Email Address</label>
              <input
                id="email"
                name="email"
                type="email"
                className={`input${errors.email ? ' input-error' : ''}`}
                placeholder="you@example.com"
                value={form.email}
                onChange={handleChange}
                autoComplete="email"
              />
              {errors.email && <span className="error-text">{errors.email}</span>}
            </div>

            <div className="form-group">
              <label className="label" htmlFor="password">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                className={`input${errors.password ? ' input-error' : ''}`}
                placeholder="Min. 6 characters"
                value={form.password}
                onChange={handleChange}
                autoComplete="new-password"
              />
              {form.password && strength && (
                <div style={{ marginTop: '0.4rem' }}>
                  <div style={{ height: '4px', background: 'var(--color-surface2)', borderRadius: '99px', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: strength.width,
                        background: strength.color,
                        borderRadius: '99px',
                        transition: 'width 0.3s ease, background 0.3s ease',
                      }}
                    />
                  </div>
                  <div style={{ fontSize: '0.7rem', color: strength.color, marginTop: '0.2rem', fontWeight: 600 }}>
                    {strength.label}
                  </div>
                </div>
              )}
              {errors.password && <span className="error-text">{errors.password}</span>}
            </div>

            <div className="form-group">
              <label className="label" htmlFor="confirm">Confirm Password</label>
              <input
                id="confirm"
                name="confirm"
                type="password"
                className={`input${errors.confirm ? ' input-error' : ''}`}
                placeholder="Re-enter password"
                value={form.confirm}
                onChange={handleChange}
                autoComplete="new-password"
              />
              {errors.confirm && <span className="error-text">{errors.confirm}</span>}
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              disabled={loading}
              style={{ width: '100%', marginTop: '0.5rem' }}
            >
              {loading ? (
                <>
                  <span className="loading-spinner-sm" />
                  Creating account…
                </>
              ) : (
                'Create Free Account'
              )}
            </button>
          </form>

          <div style={{ marginTop: '1.5rem', textAlign: 'center', fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
            Already have an account?{' '}
            <Link to="/login" style={{ fontWeight: 600 }}>
              Sign in
            </Link>
          </div>

          <div style={{ marginTop: '1rem', fontSize: '0.7rem', color: 'var(--color-text-dim)', textAlign: 'center' }}>
            By creating an account, you agree to our Terms of Service and Privacy Policy.
          </div>
        </div>
      </div>
    </div>
  );
}
