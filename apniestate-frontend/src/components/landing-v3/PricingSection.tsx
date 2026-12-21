import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, X as CloseIcon, Sparkles, Layers, Building2, ArrowRight, Globe } from 'lucide-react';
import {
  COMMERCIAL_PLAN_DEFINITIONS,
  DURATION_PACKAGES,
  ONE_TIME_SETUP_COST_INR,
  SUPPORTED_CURRENCIES,
  calculatePlanPricing,
  formatCurrencyFromINR,
  type CurrencyCode,
  type DurationOption,
} from '@/config/pricing';

interface PricingSectionProps {
  onBookDemo?: (planName?: string) => void;
}

const DURATIONS: DurationOption[] = [1, 4, 6, 12];

export default function PricingSection({ onBookDemo }: PricingSectionProps) {
  const [dur, setDur] = useState<DurationOption>(12);
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const durObj = DURATION_PACKAGES[dur];
  const fmt = (inrAmount: number) => formatCurrencyFromINR(inrAmount, currency);

  return (
    <section id="pricing" className="ae-section" style={{ background: '#F8FAFC' }}>
      <div className="ae-container">
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div className="ae-label" style={{ color: '#2648E7', marginBottom: 12 }}>
            Transparent Pricing
          </div>
          <h2
            className="ae-heading-lg"
            style={{
              fontSize: 'clamp(1.8rem, 3.5vw, 2.8rem)',
              color: '#0B132B',
              marginBottom: 12,
            }}
          >
            Smart Solution. Affordable Price.
          </h2>
          <p className="ae-body" style={{ maxWidth: 540, margin: '0 auto 18px', fontSize: 16 }}>
            Everything you need to manage, grow &amp; scale your real estate and construction business.
          </p>

          {/* One-time setup pill matching brochure + currency picker */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 16px',
                borderRadius: 100,
                background: '#EEF2FF',
                border: '1px solid #C7D2FE',
                color: '#1E3A8A',
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              <span>One-Time Setup Cost:</span>
              <strong style={{ color: '#2648E7', fontSize: 14 }}>{fmt(ONE_TIME_SETUP_COST_INR)}</strong>
            </div>

            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 12px',
                borderRadius: 100,
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                fontSize: 13,
                fontWeight: 600,
                color: '#0F172A',
              }}
            >
              <Globe size={15} style={{ color: '#2648E7' }} />
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                aria-label="Select pricing currency"
                style={{
                  border: 'none',
                  background: 'transparent',
                  fontSize: 13,
                  fontWeight: 700,
                  color: '#0F172A',
                  cursor: 'pointer',
                  outline: 'none',
                }}
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Duration Selector */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 44 }}>
          <div
            style={{
              display: 'inline-flex',
              gap: 4,
              padding: 5,
              borderRadius: 16,
              background: '#FFFFFF',
              border: '1px solid #E2E8F0',
              boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            {DURATIONS.map((months) => {
              const d = DURATION_PACKAGES[months];
              return (
                <button
                  key={months}
                  type="button"
                  onClick={() => setDur(months)}
                  style={{
                    padding: '10px 20px',
                    borderRadius: 12,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 700,
                    fontFamily: 'var(--ae-font-display)',
                    transition: 'all 0.2s ease',
                    background: dur === months ? '#2648E7' : 'transparent',
                    color: dur === months ? '#FFFFFF' : '#64748B',
                    boxShadow: dur === months ? '0 4px 14px rgba(38, 72, 231, 0.35)' : 'none',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span>{d.label}</span>
                  {d.badge && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '2px 6px',
                        borderRadius: 6,
                        background:
                          dur === months
                            ? 'rgba(255,255,255,0.22)'
                            : d.discountRate > 0
                            ? 'rgba(252,195,0,0.2)'
                            : '#F1F5F9',
                        color: dur === months ? '#FCC300' : d.discountRate > 0 ? '#B45309' : '#64748B',
                        textTransform: 'uppercase',
                      }}
                    >
                      {d.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Plan Cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: 28,
            alignItems: 'stretch',
          }}
        >
          {COMMERCIAL_PLAN_DEFINITIONS.map((plan) => {
            const calc = calculatePlanPricing(plan, dur);
            const Icon =
              plan.id === 'ENTERPRISE' ? Sparkles : plan.id === 'PROFESSIONAL' ? Building2 : Layers;

            return (
              <div
                key={plan.id}
                style={{
                  position: 'relative',
                  borderRadius: 24,
                  padding: '34px 28px',
                  border: plan.isRecommended ? '2px solid #2648E7' : '1px solid #E2E8F0',
                  background: '#FFFFFF',
                  display: 'flex',
                  flexDirection: 'column',
                  boxShadow: plan.isRecommended
                    ? '0 20px 50px rgba(38, 72, 231, 0.12)'
                    : '0 4px 16px rgba(0,0,0,0.03)',
                  transform: plan.isRecommended ? 'scale(1.02)' : 'none',
                }}
              >
                {plan.isRecommended && (
                  <div
                    style={{
                      position: 'absolute',
                      top: -14,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      padding: '6px 20px',
                      borderRadius: 100,
                      background: 'linear-gradient(135deg, #FCC300, #F59E0B)',
                      color: '#0B132B',
                      fontSize: 11,
                      fontWeight: 800,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      fontFamily: 'var(--ae-font-display)',
                      whiteSpace: 'nowrap',
                      boxShadow: '0 4px 12px rgba(252,195,0,0.35)',
                    }}
                  >
                    Most Popular
                  </div>
                )}

                {/* Plan Header */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 14,
                      background: plan.isRecommended ? '#2648E7' : '#F1F5F9',
                      color: plan.isRecommended ? '#FFFFFF' : '#64748B',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon size={24} />
                  </div>
                  <div>
                    <h3
                      style={{
                        fontSize: 22,
                        fontWeight: 800,
                        color: '#0F172A',
                        fontFamily: 'var(--ae-font-display)',
                        margin: 0,
                      }}
                    >
                      {plan.name}
                    </h3>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: plan.isRecommended ? '#2648E7' : '#64748B',
                        fontFamily: 'var(--ae-font-display)',
                      }}
                    >
                      {plan.maxProjects}
                    </span>
                  </div>
                </div>

                <p
                  style={{
                    fontSize: 13.5,
                    color: '#64748B',
                    marginBottom: 20,
                    lineHeight: 1.55,
                    minHeight: 42,
                  }}
                >
                  {plan.description}
                </p>

                {/* Monthly Pricing Display */}
                <div
                  style={{
                    padding: 18,
                    borderRadius: 16,
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    marginBottom: 24,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
                    <span
                      style={{
                        fontSize: 32,
                        fontWeight: 900,
                        color: '#0F172A',
                        fontFamily: 'var(--ae-font-display)',
                      }}
                    >
                      {fmt(calc.effectiveMonthly)}
                    </span>
                    <span style={{ fontSize: 14, color: '#64748B', fontWeight: 600 }}>/ month</span>
                  </div>

                  {durObj.discountRate > 0 ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                      <span style={{ textDecoration: 'line-through', color: '#94A3B8' }}>
                        {fmt(plan.monthlyPrice)}/mo
                      </span>
                      <span
                        style={{
                          fontWeight: 800,
                          color: '#059669',
                          background: '#ECFDF5',
                          padding: '2px 8px',
                          borderRadius: 6,
                        }}
                      >
                        Save {calc.discountPercent}%
                      </span>
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: '#64748B' }}>Standard monthly rate</div>
                  )}

                  <div
                    style={{
                      marginTop: 10,
                      paddingTop: 10,
                      borderTop: '1px solid #E2E8F0',
                      fontSize: 12,
                      color: '#64748B',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    {dur > 1 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>{dur} Months plan subtotal:</span>
                        <strong style={{ color: '#0F172A' }}>{fmt(calc.subscriptionAmount)}</strong>
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>One-time setup cost:</span>
                      <strong style={{ color: '#2648E7' }}>{fmt(calc.setupCost)}</strong>
                    </div>
                  </div>
                </div>

                {/* Feature List */}
                <div style={{ flex: 1, marginBottom: 24 }}>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      color: '#94A3B8',
                      letterSpacing: '0.08em',
                      marginBottom: 12,
                      fontFamily: 'var(--ae-font-display)',
                    }}
                  >
                    Features Included:
                  </div>
                  <ul
                    style={{
                      listStyle: 'none',
                      padding: 0,
                      margin: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    {plan.features.map((feat, idx) => (
                      <li
                        key={idx}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 10,
                          fontSize: 13,
                          color: feat.included ? (feat.highlight ? '#0F172A' : '#334155') : '#94A3B8',
                          fontWeight: feat.highlight ? 700 : 500,
                          textDecoration: feat.included ? 'none' : 'line-through',
                        }}
                      >
                        <div
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: '50%',
                            background: feat.included ? '#ECFDF5' : '#F1F5F9',
                            color: feat.included ? '#10B981' : '#94A3B8',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            marginTop: 1,
                          }}
                        >
                          {feat.included ? <Check size={12} strokeWidth={3} /> : <CloseIcon size={11} />}
                        </div>
                        <span>{feat.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* CTA Buttons */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <Link
                    to="/signup"
                    className={plan.isRecommended ? 'ae-btn ae-btn-primary' : 'ae-btn ae-btn-outline'}
                    style={{
                      width: '100%',
                      justifyContent: 'center',
                      padding: '13px 18px',
                      fontSize: 14.5,
                    }}
                  >
                    Get Started <ArrowRight size={16} />
                  </Link>
                  {onBookDemo && (
                    <button
                      type="button"
                      onClick={() => onBookDemo(plan.name)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#2648E7',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        padding: '6px',
                      }}
                    >
                      Book 10-Min Demo for {plan.name}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {currency !== 'INR' && (
          <p style={{ textAlign: 'center', fontSize: 12, color: '#64748B', marginTop: 22 }}>
            * Approximate display conversion in {currency}. Online checkout settles in INR ({formatCurrencyFromINR(ONE_TIME_SETUP_COST_INR, 'INR')} setup + plan fee).
          </p>
        )}
      </div>
    </section>
  );
}
