import { useState, useEffect, useRef, type FormEvent, type KeyboardEvent, type ClipboardEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  MapPin,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import Logo from '@/components/shared/Logo';
import '@/styles/login.css';

type ResetStep = 'email' | 'otp' | 'password' | 'done';

function formatResetError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 404 || err.status === 405) {
      return 'Password reset is temporarily unavailable. Please refresh and try again shortly.';
    }
    const cleaned = err.message
      .replace(/^(email|otp|newPassword|resetToken):\s*/i, '')
      .trim();
    return cleaned || fallback;
  }
  return fallback;
}

export default function ForgotPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, logout } = useAuth();
  const initialEmail = ((location.state as { email?: string } | null)?.email || '').trim().toLowerCase();

  const [step, setStep] = useState<ResetStep>('email');
  const [email, setEmail] = useState(initialEmail);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step === 'otp') {
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 50);
    }
  }, [step]);

  const cleanEmail = email.trim().toLowerCase();
  const otpCode = otpDigits.join('');

  const hasMinLen = newPassword.length >= 8;
  const hasLetter = /[A-Za-z]/.test(newPassword);
  const hasNumber = /\d/.test(newPassword);
  const hasStrongBonus = /[^A-Za-z0-9]/.test(newPassword) && /[A-Z]/.test(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const passwordValid = hasMinLen && hasLetter && hasNumber && passwordsMatch;

  const strengthScore =
    (hasMinLen ? 1 : 0) + (hasLetter ? 1 : 0) + (hasNumber ? 1 : 0) + (hasStrongBonus ? 1 : 0);
  const strengthWidth = `${(strengthScore / 4) * 100}%`;
  const strengthColor =
    strengthScore <= 1 ? '#FCA5A5' : strengthScore <= 2 ? '#FDE68A' : strengthScore === 3 ? '#6EE7B7' : '#34D399';

  const requestCode = async (isResend = false) => {
    if (!navigator.onLine) {
      setError('You appear to be offline. Connect to the internet to continue.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setError('');
    setInfoMessage('');
    if (isResend) setResending(true);
    else setLoading(true);

    try {
      const res = await authApi.forgotPassword(cleanEmail);
      const nextCooldown = res.data?.cooldownSeconds ?? 60;
      setCooldown(nextCooldown);
      setOtpDigits(['', '', '', '', '', '']);
      setStep('otp');
      setInfoMessage(
        res.message || "If an active account exists with this email, a 6-digit verification code has been sent."
      );
    } catch (err) {
      setError(formatResetError(err, 'Unable to send verification code. Please check your connection and try again.'));
    } finally {
      setLoading(false);
      setResending(false);
    }
  };

  const handleRequestSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await requestCode(false);
  };

  const handleOtpChange = (index: number, raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '');
    if (!digitsOnly) {
      const next = [...otpDigits];
      next[index] = '';
      setOtpDigits(next);
      return;
    }

    // Handle mobile autofill or quick multi-digit input
    if (digitsOnly.length > 1) {
      const next = ['', '', '', '', '', ''];
      for (let i = 0; i < 6; i++) {
        next[i] = digitsOnly[i] || '';
      }
      setOtpDigits(next);
      const focusIdx = Math.min(digitsOnly.length, 5);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = digitsOnly;
    setOtpDigits(next);
    if (index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      e.preventDefault();
      const next = [...otpDigits];
      next[index - 1] = '';
      setOtpDigits(next);
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setOtpDigits(next);
    const focusIdx = Math.min(pasted.length, 5);
    otpInputRefs.current[focusIdx]?.focus();
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    if (!navigator.onLine) {
      setError('You appear to be offline. Connect to the internet to verify your code.');
      return;
    }
    if (otpCode.length !== 6) {
      setError('Please enter all 6 digits of your verification code.');
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.verifyResetOtp(cleanEmail, otpCode);
      const token = res.data?.resetToken;
      if (!token) {
        setError('Verification failed. Please request a new code.');
        return;
      }
      setResetToken(token);
      setStep('password');
      setInfoMessage('Code verified. Create your new password below.');
    } catch (err) {
      setError(formatResetError(err, 'Unable to verify code. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    if (!navigator.onLine) {
      setError('You appear to be offline. Connect to the internet to update your password.');
      return;
    }
    if (!hasMinLen || !hasLetter || !hasNumber) {
      setError('Password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!resetToken) {
      setError('Your reset session has expired. Please start again.');
      setStep('email');
      return;
    }

    setLoading(true);
    try {
      await authApi.resetPassword({ resetToken, newPassword });
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
      if (isAuthenticated) {
        await logout().catch(() => {});
      }
      setStep('done');
    } catch (err) {
      const msg = formatResetError(err, 'Unable to update password right now. Please try again.');
      setError(msg);
      if (msg.toLowerCase().includes('already been used') || msg.toLowerCase().includes('expired')) {
        setResetToken('');
      }
    } finally {
      setLoading(false);
    }
  };

  const stepIndex = step === 'email' ? 1 : step === 'otp' ? 2 : 3;

  return (
    <div className="login-page-premium">
      <div className="login-container">
        <div className="login-card">
          <div className="login-left" />

          <div className="login-right">
            <div className="login-form-content">
              <div className="form-logo-wrapper">
                <Logo size="lg" />
              </div>

              {step !== 'done' ? (
                <>
                  <h2>Reset Password</h2>
                  <p className="login-subtitle" style={{ marginBottom: '18px' }}>
                    {step === 'email' && 'Enter your registered email to get a 6-digit code'}
                    {step === 'otp' && 'Enter the 6-digit code sent to your inbox'}
                    {step === 'password' && 'Set a new password for your account'}
                  </p>

                  <div className="forgot-steps" aria-label="Reset progress">
                    <div className={`forgot-step-pill ${stepIndex === 1 ? 'active' : stepIndex > 1 ? 'done' : ''}`}>
                      1. Email
                    </div>
                    <div className={`forgot-step-pill ${stepIndex === 2 ? 'active' : stepIndex > 2 ? 'done' : ''}`}>
                      2. Verify
                    </div>
                    <div className={`forgot-step-pill ${stepIndex === 3 ? 'active' : ''}`}>
                      3. Password
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <h2>Password Updated</h2>
                  <p className="login-subtitle" style={{ marginBottom: '20px' }}>
                    Your account credentials have been secured
                  </p>
                </>
              )}

              {infoMessage && step !== 'done' && (
                <div className="login-info" role="status">
                  <ShieldCheck size={18} />
                  <span>{infoMessage}</span>
                </div>
              )}

              {error && (
                <div className="login-error" role="alert">
                  <AlertCircle size={18} />
                  <span>{error}</span>
                </div>
              )}

              {step === 'email' && (
                <form onSubmit={handleRequestSubmit}>
                  <div className="form-group">
                    <label className="form-label" htmlFor="reset-email">Account Email</label>
                    <input
                      id="reset-email"
                      type="email"
                      className="form-input"
                      placeholder="name@company.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      autoComplete="email"
                      autoFocus
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary btn-full login-btn"
                    disabled={loading || !cleanEmail}
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                  >
                    <Mail size={16} />
                    <span>{loading ? 'Sending Code...' : 'Send Verification Code'}</span>
                  </button>
                </form>
              )}

              {step === 'otp' && (
                <form onSubmit={handleVerifyOtp}>
                  <div className="otp-email-chip">
                    <span>Code sent to <strong>{cleanEmail}</strong></span>
                    <button
                      type="button"
                      className="otp-change-btn"
                      onClick={() => {
                        setStep('email');
                        setError('');
                        setInfoMessage('');
                      }}
                    >
                      Change
                    </button>
                  </div>

                  <div className="form-group" style={{ marginBottom: '10px' }}>
                    <label className="form-label" htmlFor="otp-digit-0">6-Digit Verification Code</label>
                    <div className="otp-boxes-row">
                      {otpDigits.map((digit, idx) => (
                        <input
                          key={idx}
                          id={`otp-digit-${idx}`}
                          ref={(el) => {
                            otpInputRefs.current[idx] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={idx === 0 ? 6 : 1}
                          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                          aria-label={`Verification code digit ${idx + 1}`}
                          className="otp-digit-box"
                          value={digit}
                          onChange={(e) => handleOtpChange(idx, e.target.value)}
                          onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                          onPaste={handleOtpPaste}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="otp-resend-row">
                    <span>Valid for 10 min</span>
                    <button
                      type="button"
                      className="otp-resend-btn"
                      onClick={() => requestCode(true)}
                      disabled={cooldown > 0 || resending}
                    >
                      {resending
                        ? 'Sending...'
                        : cooldown > 0
                        ? `Resend in ${cooldown}s`
                        : 'Resend code'}
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary btn-full login-btn"
                    disabled={loading || otpCode.length !== 6}
                  >
                    {loading ? 'Verifying...' : 'Verify Code'}
                  </button>
                </form>
              )}

              {step === 'password' && (
                <form onSubmit={handleResetPassword}>
                  <div className="form-group">
                    <label className="form-label" htmlFor="reset-new-password">New Password</label>
                    <div className="password-input-wrap">
                      <input
                        id="reset-new-password"
                        type={showNewPassword ? 'text' : 'password'}
                        className="form-input"
                        placeholder="Create new password (min 8 chars)"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        required
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={72}
                        autoFocus
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowNewPassword((v) => !v)}
                      >
                        {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>

                  <div className="pwd-strength-wrap">
                    <div className="pwd-strength-track">
                      <div
                        className="pwd-strength-fill"
                        style={{ width: strengthWidth, backgroundColor: strengthColor }}
                      />
                    </div>
                    <div className="pwd-checklist">
                      <div className={`pwd-rule ${hasMinLen ? 'met' : ''}`}>
                        <CheckCircle2 size={13} />
                        <span>8+ characters</span>
                      </div>
                      <div className={`pwd-rule ${hasLetter ? 'met' : ''}`}>
                        <CheckCircle2 size={13} />
                        <span>One letter</span>
                      </div>
                      <div className={`pwd-rule ${hasNumber ? 'met' : ''}`}>
                        <CheckCircle2 size={13} />
                        <span>One number</span>
                      </div>
                      <div className={`pwd-rule ${passwordsMatch ? 'met' : ''}`}>
                        <CheckCircle2 size={13} />
                        <span>Passwords match</span>
                      </div>
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="reset-confirm-password">Confirm New Password</label>
                    <div className="password-input-wrap">
                      <input
                        id="reset-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        className="form-input"
                        placeholder="Re-enter new password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={72}
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        aria-label={showConfirmPassword ? 'Hide confirmation' : 'Show confirmation'}
                        onClick={() => setShowConfirmPassword((v) => !v)}
                      >
                        {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary btn-full login-btn"
                    disabled={loading || !passwordValid}
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                  >
                    <KeyRound size={16} />
                    <span>{loading ? 'Updating Password...' : 'Update Password'}</span>
                  </button>
                </form>
              )}

              {step === 'done' && (
                <div>
                  <div className="login-info" style={{ marginBottom: '22px' }}>
                    <CheckCircle2 size={20} />
                    <span>
                      Password changed for <strong>{cleanEmail}</strong>. All previous active sessions across browsers and mobile apps have been signed out for security.
                    </span>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-full login-btn"
                    onClick={() => navigate('/login', { replace: true, state: { email: cleanEmail } })}
                  >
                    Sign In with New Password
                  </button>
                </div>
              )}

              {step !== 'done' && (
                <div className="login-footer-links" style={{ marginTop: '20px' }}>
                  <p style={{ margin: 0 }}>
                    <Link
                      to="/login"
                      state={cleanEmail ? { email: cleanEmail } : undefined}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <ArrowLeft size={14} />
                      <span>Back to Sign In</span>
                    </Link>
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="login-footer-badges">
        <div className="badge-item">
          <ShieldCheck size={24} color="var(--color-cta)" />
          <div>
            <h4>Secure & Reliable</h4>
            <p>Your data is safe with us</p>
          </div>
        </div>
        <div className="badge-item">
          <MapPin size={24} color="var(--color-cta)" />
          <div>
            <h4>Project Control</h4>
            <p>Track everything in real time</p>
          </div>
        </div>
        <div className="badge-item">
          <TrendingUp size={24} color="var(--color-cta)" />
          <div>
            <h4>Cost Management</h4>
            <p>Stay on budget, always</p>
          </div>
        </div>
        <div className="badge-item">
          <Users size={24} color="var(--color-cta)" />
          <div>
            <h4>Team Collaboration</h4>
            <p>Work together, efficiently</p>
          </div>
        </div>
      </div>
    </div>
  );
}
