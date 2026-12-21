import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { X, CheckCircle2, AlertCircle, Loader2, ArrowRight, Sparkles } from 'lucide-react';
import { API_BASE } from '@/api/client';
import Logo from '@/components/shared/Logo';

const COUNTRY_CODES = [
  { code: '+91', flag: '🇮🇳', label: 'India (+91)' },
  { code: '+971', flag: '🇦🇪', label: 'UAE (+971)' },
  { code: '+1', flag: '🇺🇸', label: 'US / Canada (+1)' },
  { code: '+44', flag: '🇬🇧', label: 'UK (+44)' },
  { code: '+966', flag: '🇸🇦', label: 'Saudi Arabia (+966)' },
  { code: '+974', flag: '🇶🇦', label: 'Qatar (+974)' },
  { code: '+65', flag: '🇸🇬', label: 'Singapore (+65)' },
  { code: '+61', flag: '🇦🇺', label: 'Australia (+61)' },
  { code: '+49', flag: '🇩🇪', label: 'Europe (+49)' },
];

const WORKSPACE_INTERESTS = ['ERP + CRM', 'Construction ERP', 'Real Estate CRM'] as const;

interface DemoBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  source?: string;
  planInterest?: string;
}

export default function DemoBookingModal({
  isOpen,
  onClose,
  source = 'landing',
  planInterest,
}: DemoBookingModalProps) {
  const [name, setName] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [workspaceFocus, setWorkspaceFocus] = useState<string>('ERP + CRM');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const digits = phone.replace(/[^\d]/g, '');
    if (digits.length < 7 || digits.length > 15) {
      setError('Please enter a valid mobile number (7–15 digits).');
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    const combinedInterest = planInterest ? `${planInterest} (${workspaceFocus})` : workspaceFocus;

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/demo-request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          name: name.trim(),
          countryCode,
          phone: phone.trim(),
          email: email.trim(),
          source,
          planInterest: combinedInterest,
          website: honeypot,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        throw new Error(json?.error?.message || json?.message || 'Could not submit your demo request.');
      }
      setSubmitted(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to send request. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    setError(null);
    onClose();
  };

  return (
    <div
      onClick={resetAndClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(11, 19, 43, 0.62)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 460,
          background: '#FFFFFF',
          borderRadius: 24,
          overflow: 'hidden',
          boxShadow: '0 28px 70px rgba(11, 19, 43, 0.34)',
          border: '1px solid rgba(226, 232, 240, 0.9)',
          position: 'relative',
        }}
      >
        {/* Apni Estate Branded Top Banner */}
        <div
          style={{
            background: 'linear-gradient(135deg, #0B132B 0%, #1E3A8A 65%, #2648E7 100%)',
            padding: '20px 26px 18px',
            color: '#FFFFFF',
            position: 'relative',
          }}
        >
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close demo form"
            style={{
              position: 'absolute',
              top: 14,
              right: 14,
              width: 32,
              height: 32,
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.18)',
              background: 'rgba(255,255,255,0.12)',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <Logo size="sm" variant="light" />
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '3px 10px',
              borderRadius: 999,
              background: 'rgba(252, 195, 0, 0.16)',
              border: '1px solid rgba(252, 195, 0, 0.35)',
              color: '#FCC300',
              fontSize: 10.5,
              fontWeight: 800,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              marginBottom: 8,
            }}
          >
            <Sparkles size={11} />
            Free 10-Min Live Walkthrough
          </div>

          <h3
            style={{
              margin: '0 0 4px',
              fontSize: 22,
              fontWeight: 800,
              color: '#FFFFFF',
              fontFamily: 'var(--ae-font-display)',
              lineHeight: 1.2,
            }}
          >
            See Apni Estate Live in Action
          </h3>
          <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1' }}>
            Built for Indian builders, contractors &amp; real estate teams.
          </p>
        </div>

        {/* Form Body */}
        <div style={{ padding: '22px 26px 24px' }}>
          {submitted ? (
            <div style={{ textAlign: 'center', padding: '10px 4px' }}>
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: '50%',
                  background: '#ECFDF5',
                  color: '#10B981',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 14px',
                }}
              >
                <CheckCircle2 size={30} />
              </div>
              <h4
                style={{
                  margin: '0 0 6px',
                  fontSize: 20,
                  fontWeight: 800,
                  color: '#0B132B',
                  fontFamily: 'var(--ae-font-display)',
                }}
              >
                Demo Request Received!
              </h4>
              <p style={{ margin: '0 0 20px', fontSize: 13.5, color: '#475569', lineHeight: 1.6 }}>
                Thank you{name.trim() ? `, ${name.trim()}` : ''}. Our team will contact you on{' '}
                <strong style={{ color: '#0F172A' }}>{countryCode} {phone}</strong> shortly to schedule your personalized walkthrough.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button
                  type="button"
                  onClick={resetAndClose}
                  style={{
                    width: '100%',
                    padding: '12px 18px',
                    borderRadius: 12,
                    border: 'none',
                    background: '#2648E7',
                    color: '#FFFFFF',
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: 'pointer',
                  }}
                >
                  Continue Exploring
                </button>
                <Link
                  to="/signup"
                  onClick={resetAndClose}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    fontSize: 13,
                    fontWeight: 700,
                    color: '#2648E7',
                    textDecoration: 'none',
                    padding: '6px',
                  }}
                >
                  Or Create Your Account <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          ) : (
            <>
              {error && (
                <div
                  style={{
                    marginBottom: 14,
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: '#FEF2F2',
                    border: '1px solid #FECACA',
                    color: '#B91C1C',
                    fontSize: 12.5,
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <AlertCircle size={15} style={{ flexShrink: 0 }} />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                {/* Honeypot */}
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  style={{ position: 'absolute', opacity: 0, pointerEvents: 'none', height: 0, width: 0 }}
                  aria-hidden="true"
                />

                {/* Quick Interest Selector */}
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                    I want to see
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                    {WORKSPACE_INTERESTS.map((opt) => {
                      const active = workspaceFocus === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setWorkspaceFocus(opt)}
                          style={{
                            padding: '8px 6px',
                            borderRadius: 10,
                            border: active ? '1.5px solid #2648E7' : '1px solid #E2E8F0',
                            background: active ? '#EEF2FF' : '#F8FAFC',
                            color: active ? '#2648E7' : '#475569',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            textAlign: 'center',
                          }}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1E293B', marginBottom: 5 }}>
                    Your Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your name"
                    style={{
                      width: '100%',
                      padding: '10px 13px',
                      borderRadius: 10,
                      border: '1px solid #CBD5E1',
                      fontSize: 13.5,
                      color: '#0F172A',
                      background: '#F8FAFC',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1E293B', marginBottom: 5 }}>
                    Phone / Mobile <span style={{ color: '#EF4444' }}>*</span>
                  </label>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      borderRadius: 10,
                      border: '1px solid #CBD5E1',
                      overflow: 'hidden',
                      background: '#F8FAFC',
                    }}
                  >
                    <select
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      aria-label="Country dial code"
                      style={{
                        padding: '10px 8px 10px 10px',
                        border: 'none',
                        background: '#EEF2FF',
                        borderRight: '1px solid #E2E8F0',
                        fontSize: 13,
                        fontWeight: 700,
                        color: '#0F172A',
                        cursor: 'pointer',
                        outline: 'none',
                      }}
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.flag} {c.code}
                        </option>
                      ))}
                    </select>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Mobile number"
                      style={{
                        flex: 1,
                        padding: '10px 13px',
                        border: 'none',
                        background: 'transparent',
                        fontSize: 13.5,
                        color: '#0F172A',
                        outline: 'none',
                        minWidth: 0,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1E293B', marginBottom: 5 }}>
                    Email <span style={{ color: '#EF4444' }}>*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    style={{
                      width: '100%',
                      padding: '10px 13px',
                      borderRadius: 10,
                      border: '1px solid #CBD5E1',
                      fontSize: 13.5,
                      color: '#0F172A',
                      background: '#F8FAFC',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    marginTop: 4,
                    width: '100%',
                    padding: '13px 20px',
                    borderRadius: 12,
                    border: 'none',
                    background: 'linear-gradient(135deg, #2648E7 0%, #1D3AC7 100%)',
                    color: '#FFFFFF',
                    fontSize: 14.5,
                    fontWeight: 700,
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    opacity: submitting ? 0.75 : 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    boxShadow: '0 8px 22px rgba(38, 72, 231, 0.30)',
                  }}
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Sending Request...
                    </>
                  ) : (
                    <>
                      <span>Book Free Demo</span>
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>

                <p style={{ margin: '2px 0 0', textAlign: 'center', fontSize: 11.5, color: '#64748B' }}>
                  No spam. Direct call from the Apni Estate onboarding team.
                </p>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
