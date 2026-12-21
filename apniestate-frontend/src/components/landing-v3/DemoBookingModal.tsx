import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { X, Star, CheckCircle2, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import { API_BASE } from '@/api/client';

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
          planInterest,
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
        background: 'rgba(11, 19, 43, 0.58)',
        backdropFilter: 'blur(4px)',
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
          borderRadius: 20,
          padding: '28px 28px 26px',
          boxShadow: '0 24px 64px rgba(11, 19, 43, 0.28)',
          border: '1px solid #E2E8F0',
          position: 'relative',
        }}
      >
        <button
          type="button"
          onClick={resetAndClose}
          aria-label="Close demo form"
          style={{
            position: 'absolute',
            top: 16,
            right: 16,
            width: 32,
            height: 32,
            borderRadius: '50%',
            border: 'none',
            background: '#F1F5F9',
            color: '#475569',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <X size={16} />
        </button>

        {submitted ? (
          <div style={{ textAlign: 'center', padding: '12px 4px' }}>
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
            <h3
              style={{
                margin: '0 0 6px',
                fontSize: 22,
                fontWeight: 800,
                color: '#0F172A',
                fontFamily: 'var(--ae-font-display)',
              }}
            >
              Demo Request Sent!
            </h3>
            <p style={{ margin: '0 0 20px', fontSize: 14, color: '#475569', lineHeight: 1.6 }}>
              Thank you{name.trim() ? `, ${name.trim()}` : ''}. Our product specialist will reach out on{' '}
              <strong>{countryCode} {phone}</strong> shortly for your 10-minute live walkthrough.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                onClick={resetAndClose}
                style={{
                  width: '100%',
                  padding: '12px 18px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#2648E7',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Back to Website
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
                Or Create Account Now <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        ) : (
          <>
            <h3
              style={{
                margin: '0 0 4px',
                fontSize: 24,
                fontWeight: 800,
                color: '#0F172A',
                fontFamily: 'var(--ae-font-display)',
                paddingRight: 28,
              }}
            >
              Book Free 10 Min Demo
            </h3>
            <p style={{ margin: '0 0 8px', fontSize: 14, color: '#475569' }}>
              Fill the form to see the product live
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#BE123C' }}>
                Trusted by 10,000+ Construction companies
              </span>
              <span style={{ display: 'inline-flex', gap: 2 }}>
                {[0, 1, 2, 3, 4].map((idx) => (
                  <Star key={idx} size={14} fill="#EAB308" color="#EAB308" />
                ))}
              </span>
            </div>

            <div style={{ height: 1, background: '#E2E8F0', marginBottom: 18 }} />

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

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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

              <div>
                <label style={{ display: 'block', fontSize: 13.5, fontWeight: 600, color: '#1E293B', marginBottom: 6 }}>
                  Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Name"
                  style={{
                    width: '100%',
                    padding: '11px 14px',
                    borderRadius: 10,
                    border: '1px solid #CBD5E1',
                    fontSize: 14,
                    color: '#0F172A',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13.5, fontWeight: 600, color: '#1E293B', marginBottom: 6 }}>
                  Phone/Mobile <span style={{ color: '#DC2626' }}>*</span>
                </label>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    borderRadius: 10,
                    border: '1px solid #CBD5E1',
                    overflow: 'hidden',
                    background: '#FFFFFF',
                  }}
                >
                  <select
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    aria-label="Country dial code"
                    style={{
                      padding: '11px 8px 11px 12px',
                      border: 'none',
                      background: '#F8FAFC',
                      borderRight: '1px solid #E2E8F0',
                      fontSize: 13.5,
                      fontWeight: 600,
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
                    placeholder="Mobile Number"
                    style={{
                      flex: 1,
                      padding: '11px 14px',
                      border: 'none',
                      fontSize: 14,
                      color: '#0F172A',
                      outline: 'none',
                      minWidth: 0,
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13.5, fontWeight: 600, color: '#1E293B', marginBottom: 6 }}>
                  Email <span style={{ color: '#DC2626' }}>*</span>
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email Address"
                  style={{
                    width: '100%',
                    padding: '11px 14px',
                    borderRadius: 10,
                    border: '1px solid #CBD5E1',
                    fontSize: 14,
                    color: '#0F172A',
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
                  padding: '13px 22px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#D90452',
                  color: '#FFFFFF',
                  fontSize: 15,
                  fontWeight: 700,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  opacity: submitting ? 0.75 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  boxShadow: '0 8px 20px rgba(217, 4, 82, 0.25)',
                }}
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Submitting...
                  </>
                ) : (
                  'Submit Form'
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
