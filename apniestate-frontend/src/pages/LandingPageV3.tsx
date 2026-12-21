import { useAuth } from "@/context/AuthContext";
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import LandingNav from '@/components/landing-v3/Nav';
import HeroSection from '@/components/landing-v3/HeroSection';
import LifecycleSection from '@/components/landing-v3/LifecycleStepper';
import StakeholderSection from '@/components/landing-v3/StakeholdersSection';
import PlatformSection from '@/components/landing-v3/PlatformSection';
import BenefitsSection from '@/components/landing-v3/BenefitsSection';
import PricingSection from '@/components/landing-v3/PricingSection';
import TrustSection from '@/components/landing-v3/TrustSection';
import FinalCTA from '@/components/landing-v3/FinalCTA';
import Footer from '@/components/landing-v3/Footer';
import DemoBookingModal from '@/components/landing-v3/DemoBookingModal';

import '@/styles/landing-v3.css';

export default function LandingPageV3() {
  const { token } = useAuth();
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [demoSource, setDemoSource] = useState('landing');
  const [demoPlanInterest, setDemoPlanInterest] = useState<string | undefined>(undefined);

  const openDemoModal = (source: string, planName?: string) => {
    setDemoSource(source);
    setDemoPlanInterest(planName);
    setDemoModalOpen(true);
    try {
      sessionStorage.setItem('ae_demo_prompted', '1');
    } catch {}
  };

  useEffect(() => {
    // Set meta for landing page
    document.title = 'Apni Estate — Construction Management ERP & Real Estate CRM';

    const prev = {
      bg: document.body.style.background,
      color: document.body.style.color,
      font: document.body.style.fontFamily,
      overflow: document.body.style.overflowX,
    };

    document.body.style.background = '#FFFFFF';
    document.body.style.color = '#0F172A';
    document.body.style.fontFamily = "'Inter', system-ui, sans-serif";
    document.body.style.overflowX = 'hidden';

    // Show the 10-min demo form after 15 seconds on first unauthenticated landing visit
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      if (!token && !sessionStorage.getItem('ae_demo_prompted')) {
        timer = setTimeout(() => {
          if (!sessionStorage.getItem('ae_demo_prompted')) {
            setDemoSource('landing-auto-visit');
            setDemoPlanInterest(undefined);
            setDemoModalOpen(true);
            sessionStorage.setItem('ae_demo_prompted', '1');
          }
        }, 15000);
      }
    } catch {}

    return () => {
      if (timer) clearTimeout(timer);
      document.body.style.background = prev.bg;
      document.body.style.color = prev.color;
      document.body.style.fontFamily = prev.font;
      document.body.style.overflowX = prev.overflow;
    };
  }, [token]);

  return (
    <div className="ae-landing">
      <LandingNav onOpenDemo={() => openDemoModal('navbar')} />
      <HeroSection onOpenDemo={() => openDemoModal('hero-cta')} />
      <LifecycleSection />
      <StakeholderSection />
      <PlatformSection />
      <BenefitsSection />
      <PricingSection onBookDemo={(planName) => openDemoModal('pricing-cta', planName)} />
      <TrustSection />
      <FinalCTA onOpenDemo={() => openDemoModal('final-cta')} />
      <Footer />

      {/* Mobile sticky CTA */}
      <div className="ae-sticky-cta">
        <Link
          to={token ? "/app" : "/login"}
          style={{
            flex: 1,
            display: 'block',
            textAlign: 'center',
            background: '#0B132B',
            color: '#fff',
            padding: '12px',
            borderRadius: 12,
            fontSize: 14,
            fontWeight: 700,
            textDecoration: 'none',
            fontFamily: "'Plus Jakarta Sans', sans-serif",
          }}
        >
          {token ? "Open workspace" : "Log In"}
        </Link>
        <button
          type="button"
          onClick={() => openDemoModal('sticky-mobile-cta')}
          style={{
            flex: 1,
            display: 'block',
            textAlign: 'center',
            background: '#FCC300',
            color: '#0B132B',
            padding: '12px',
            borderRadius: 12,
            border: 'none',
            fontSize: 14,
            fontWeight: 700,
            cursor: 'pointer',
            fontFamily: "'Plus Jakarta Sans', sans-serif",
          }}
        >
          Book a Demo
        </button>
      </div>

      <DemoBookingModal
        isOpen={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
        source={demoSource}
        planInterest={demoPlanInterest}
      />
    </div>
  );
}
