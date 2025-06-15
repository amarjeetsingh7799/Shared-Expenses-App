import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const AVATAR_COLORS = [
  '#6366f1', '#8b5cf6', '#10b981', '#f59e0b',
  '#ef4444', '#3b82f6', '#ec4899', '#14b8a6',
];

function getColor(name) {
  if (!name) return AVATAR_COLORS[0];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h + name.charCodeAt(i)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[h];
}

function initials(name) {
  if (!name) return '?';
  return name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2);
}

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/login');
  }

  return (
    <nav className="navbar">
      <div className="navbar-inner">
        {/* Logo */}
        <NavLink to="/dashboard" className="navbar-logo">
          <div className="navbar-logo-icon">💸</div>
          <span className="navbar-logo-text">SplitSense</span>
        </NavLink>

        {/* Nav Links */}
        <div className="navbar-nav">
          <NavLink
            to="/dashboard"
            className={({ isActive }) => `navbar-link${isActive ? ' active' : ''}`}
          >
            <span>🏠</span>
            <span>Dashboard</span>
          </NavLink>
          <NavLink
            to="/import"
            className={({ isActive }) => `navbar-link${isActive ? ' active' : ''}`}
          >
            <span>⬆</span>
            <span>Import CSV</span>
          </NavLink>
        </div>

        {/* Right Side: User + Logout */}
        <div className="navbar-right">
          {user && (
            <div className="navbar-user">
              <div
                className="navbar-avatar"
                title={user.name}
                style={{ background: getColor(user.name) }}
              >
                {initials(user.name)}
              </div>
              <div className="navbar-user-name" style={{ display: 'none' }}>
                {user.name}
              </div>
            </div>
          )}
          <button
            className="btn btn-ghost btn-sm"
            onClick={handleLogout}
            style={{ color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.375rem' }}
          >
            <span>↩</span>
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </nav>
  );
}
