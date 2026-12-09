import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  X,
  ArrowRight,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  HelpCircle,
  Compass,
  Lightbulb,
  Folder,
  Calendar,
  Users,
  Phone,
  CheckCircle2,
  Plus,
  UploadCloud,
  Sparkles,
  Building2,
  Wallet,
  ShoppingCart,
  Truck,
  BarChart3,
  ClipboardList,
  Bell,
  ShieldCheck,
  SlidersHorizontal,
  FileText,
  Clock,
  Target,
  Home,
  Play,
  Pause,
  ExternalLink,
} from 'lucide-react';
import {
  resolvePageTutorial,
  getOverallAppSlides,
  type SimulationIconKey,
  type TutorialUserContext,
} from '@/config/tutorialCatalog';

interface TutorialSlideshowProps {
  isOpen: boolean;
  onClose: () => void;
  userContext: TutorialUserContext;
}

interface TargetBox {
  top: number;
  left: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

function SimIcon({ icon, active }: { icon: SimulationIconKey; active: boolean }) {
  const cls = `shrink-0 ${active ? 'text-white' : 'text-[#2648E7]'}`;
  const size = 16;
  switch (icon) {
    case 'folder':
      return <Folder size={size} className={cls} />;
    case 'calendar':
      return <Calendar size={size} className={cls} />;
    case 'users':
      return <Users size={size} className={cls} />;
    case 'phone':
      return <Phone size={size} className={cls} />;
    case 'check':
      return <CheckCircle2 size={size} className={cls} />;
    case 'plus':
      return <Plus size={size} className={cls} />;
    case 'upload':
      return <UploadCloud size={size} className={cls} />;
    case 'sparkles':
      return <Sparkles size={size} className={cls} />;
    case 'building':
      return <Building2 size={size} className={cls} />;
    case 'wallet':
      return <Wallet size={size} className={cls} />;
    case 'cart':
      return <ShoppingCart size={size} className={cls} />;
    case 'truck':
      return <Truck size={size} className={cls} />;
    case 'chart':
      return <BarChart3 size={size} className={cls} />;
    case 'clipboard':
      return <ClipboardList size={size} className={cls} />;
    case 'bell':
      return <Bell size={size} className={cls} />;
    case 'shield':
      return <ShieldCheck size={size} className={cls} />;
    case 'sliders':
      return <SlidersHorizontal size={size} className={cls} />;
    case 'file':
      return <FileText size={size} className={cls} />;
    case 'clock':
      return <Clock size={size} className={cls} />;
    case 'target':
      return <Target size={size} className={cls} />;
    case 'home':
      return <Home size={size} className={cls} />;
    default:
      return <HelpCircle size={size} className={cls} />;
  }
}

export default function TutorialSlideshow({ isOpen, onClose, userContext }: TutorialSlideshowProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const [guideMode, setGuideMode] = useState<'page' | 'app'>('page');
  const [slideIndex, setSlideIndex] = useState(0);
  const [simStepIndex, setSimStepIndex] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [targetBox, setTargetBox] = useState<TargetBox | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const pageBundle = useMemo(
    () => resolvePageTutorial(location.pathname, location.search, userContext),
    [location.pathname, location.search, userContext]
  );

  const appSlides = useMemo(() => getOverallAppSlides(userContext), [userContext]);

  const activeSlides = guideMode === 'page' ? pageBundle.slides : appSlides;
  const safeIndex = Math.min(slideIndex, Math.max(0, activeSlides.length - 1));
  const currentSlide = activeSlides[safeIndex] || activeSlides[0];

  // Reset to slide 0 when route/mode changes
  useEffect(() => {
    setSlideIndex(0);
    setSimStepIndex(0);
    setIsAutoPlaying(true);
  }, [location.pathname, location.search, guideMode, isOpen]);

  // Reset simulation step when switching slides
  useEffect(() => {
    setSimStepIndex(0);
    setIsAutoPlaying(true);
  }, [safeIndex]);

  // Measure target element cleanly once per slide change / resize (zero scroll lag)
  const measureTarget = useCallback(() => {
    if (!isOpen || !currentSlide?.targetSelector) {
      setTargetBox(null);
      return;
    }

    const el = document.querySelector(currentSlide.targetSelector) as HTMLElement | null;
    if (!el) {
      setTargetBox(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) {
      setTargetBox(null);
      return;
    }

    // Only scroll gently into view on desktop/mobile if far off-screen
    const vpH = window.innerHeight;
    const vpW = window.innerWidth;
    if (rect.bottom < 0 || rect.top > vpH || rect.right < 0 || rect.left > vpW) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      window.setTimeout(() => {
        const r2 = el.getBoundingClientRect();
        if (r2.width >= 4 && r2.height >= 4) {
          setTargetBox({
            top: r2.top,
            left: r2.left,
            width: r2.width,
            height: r2.height,
            centerX: r2.left + r2.width / 2,
            centerY: r2.top + r2.height / 2,
          });
        } else {
          setTargetBox(null);
        }
      }, 280);
      return;
    }

    setTargetBox({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      centerX: rect.left + rect.width / 2,
      centerY: rect.top + rect.height / 2,
    });
  }, [isOpen, currentSlide]);

  useEffect(() => {
    if (!isOpen) return;
    const raf = window.requestAnimationFrame(measureTarget);
    const onResize = () => window.requestAnimationFrame(measureTarget);
    window.addEventListener('resize', onResize);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [isOpen, measureTarget]);

  // Lightweight CSS-driven simulation step cycler (1.5s interval, pauses if closed or toggled)
  useEffect(() => {
    if (!isOpen || !isAutoPlaying || !currentSlide?.simulationSteps?.length) return;
    const count = currentSlide.simulationSteps.length;
    if (count <= 1) return;
    const timer = window.setInterval(() => {
      setSimStepIndex((prev) => (prev + 1) % count);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [isOpen, isAutoPlaying, currentSlide]);

  const goPrev = useCallback(() => {
    setSlideIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const goNext = useCallback(() => {
    if (safeIndex + 1 >= activeSlides.length) {
      onClose();
    } else {
      setSlideIndex((prev) => Math.min(activeSlides.length - 1, prev + 1));
    }
  }, [safeIndex, activeSlides.length, onClose]);

  // Keyboard shortcuts (Escape, Left, Right)
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose, goNext, goPrev]);

  if (!isOpen || !currentSlide) return null;

  // Determine smart pointer badge direction & modal placement around spotlight
  const vpW = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vpH = typeof window !== 'undefined' ? window.innerHeight : 768;
  const hasVisibleSpotlight = Boolean(
    targetBox &&
      targetBox.top >= -10 &&
      targetBox.left >= -10 &&
      targetBox.top + targetBox.height <= vpH + 10 &&
      targetBox.left + targetBox.width <= vpW + 10
  );

  // Place arrow above or below the highlighted element cleanly
  let pointerPlacement: 'below' | 'above' = 'below';
  if (hasVisibleSpotlight && targetBox) {
    if (targetBox.top + targetBox.height + 64 > vpH) {
      pointerPlacement = 'above';
    }
  }

  // Push modal opposite half when spotlight is in top/bottom band on larger screens so element stays visible
  let verticalAlignClass = 'items-center';
  if (hasVisibleSpotlight && targetBox && vpH >= 640) {
    if (targetBox.centerY < vpH * 0.34) {
      verticalAlignClass = 'items-end sm:items-end pb-4 sm:pb-8';
    } else if (targetBox.centerY > vpH * 0.66) {
      verticalAlignClass = 'items-start sm:items-start pt-4 sm:pt-8';
    }
  }

  const pointerLeft = targetBox
    ? Math.max(70, Math.min(vpW - 70, targetBox.centerX))
    : vpW / 2;

  const isLastSlide = safeIndex === activeSlides.length - 1;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Interactive App Tutorial"
      onTouchStart={(e) => {
        touchStartXRef.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartXRef.current === null) return;
        const deltaX = (e.changedTouches[0]?.clientX ?? touchStartXRef.current) - touchStartXRef.current;
        touchStartXRef.current = null;
        if (Math.abs(deltaX) > 48) {
          if (deltaX < 0) goNext();
          else goPrev();
        }
      }}
    >
      {/* Dim Backdrop (Spotlight cutout creates soft backdrop automatically when visible) */}
      {hasVisibleSpotlight && targetBox ? (
        <>
          <div
            className="fixed inset-0 cursor-pointer"
            onClick={onClose}
            aria-hidden="true"
          />
          <div
            className="fixed rounded-2xl pointer-events-none transition-all duration-300 ease-out ring-2 ring-[#FCC300] ring-offset-2 ring-offset-[#2648E7]/20"
            style={{
              top: Math.max(4, targetBox.top - 6),
              left: Math.max(4, targetBox.left - 6),
              width: targetBox.width + 12,
              height: targetBox.height + 12,
              boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.58)',
            }}
          />

          {/* Floating Animated Game-Style Arrow pointing straight at target */}
          <div
            className="fixed z-[122] pointer-events-none -translate-x-1/2 transition-all duration-300 ease-out"
            style={{
              left: pointerLeft,
              top:
                pointerPlacement === 'below'
                  ? Math.min(vpH - 48, targetBox.top + targetBox.height + 14)
                  : Math.max(10, targetBox.top - 48),
            }}
          >
            <div className="flex flex-col items-center gap-1 animate-bounce">
              {pointerPlacement === 'below' && (
                <div className="size-7 rounded-full bg-[#FCC300] text-[#0D1117] flex items-center justify-center shadow-lg ring-2 ring-white">
                  <ArrowUp size={16} strokeWidth={3} />
                </div>
              )}
              <span className="px-2.5 py-0.5 rounded-full bg-[#0D1117] text-[#FCC300] text-[11px] font-black tracking-wide shadow-md whitespace-nowrap border border-white/20">
                Look here
              </span>
              {pointerPlacement === 'above' && (
                <div className="size-7 rounded-full bg-[#FCC300] text-[#0D1117] flex items-center justify-center shadow-lg ring-2 ring-white">
                  <ArrowDown size={16} strokeWidth={3} />
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <div
          className="fixed inset-0 bg-slate-900/60 transition-opacity duration-200"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Slideshow Card Wrapper */}
      <div
        className={`relative z-[121] min-h-full flex justify-center p-3 sm:p-5 pointer-events-none ${verticalAlignClass}`}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-blue-100 overflow-hidden transition-all duration-200 animate-in fade-in zoom-in-95"
        >
          {/* ─── Top Header (Blue-White Mix matching Web Theme) ─── */}
          <div className="bg-gradient-to-r from-[#2648E7] via-[#2f52f0] to-[#1e3bbd] px-4 sm:px-6 py-3.5 text-white">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="size-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <HelpCircle size={18} className="text-[#FCC300]" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-blue-100 truncate">
                    {guideMode === 'page' ? pageBundle.pageTitle : 'Complete Web Walkthrough'}
                  </p>
                  <p className="text-xs sm:text-sm font-black text-white truncate">
                    {guideMode === 'page'
                      ? pageBundle.pageSummary
                      : 'Simple guide showing how everything fits together'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="size-8 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                aria-label="Close tutorial"
              >
                <X size={17} />
              </button>
            </div>

            {/* Mode Switcher Tabs: This Page vs Full Web Guide */}
            <div className="mt-3 flex items-center justify-between gap-2 flex-wrap">
              <div className="inline-flex bg-black/20 p-1 rounded-xl gap-1">
                <button
                  type="button"
                  onClick={() => setGuideMode('page')}
                  className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                    guideMode === 'page'
                      ? 'bg-white text-[#2648E7] shadow-sm'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  <Sparkles size={12} />
                  <span>This Page ({pageBundle.slides.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGuideMode('app')}
                  className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                    guideMode === 'app'
                      ? 'bg-white text-[#2648E7] shadow-sm'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  <Compass size={12} />
                  <span>Full Web Guide ({appSlides.length})</span>
                </button>
              </div>

              <span className="px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-extrabold text-white">
                Slide {safeIndex + 1} of {activeSlides.length}
              </span>
            </div>
          </div>

          {/* ─── Progress Strip ─── */}
          <div className="h-1 bg-slate-100 w-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#2648E7] to-[#60A5FA] transition-all duration-300 ease-out"
              style={{ width: `${((safeIndex + 1) / activeSlides.length) * 100}%` }}
            />
          </div>

          {/* ─── Slide Content Body ─── */}
          <div className="p-4 sm:p-6 space-y-4">
            {/* Title + Simple What To Do */}
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2648E7] border border-blue-200/80 text-[11px] font-black mb-1.5">
                <span>{currentSlide.badge}</span>
              </div>
              <h2
                className="text-lg sm:text-xl font-black text-slate-900 leading-snug"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {currentSlide.title}
              </h2>
              <p className="text-sm text-slate-600 font-medium mt-1 leading-relaxed">
                {currentSlide.whatToDo}
              </p>
            </div>

            {/* ─── Interactive Simulation Flowchart with Arrows ─── */}
            <div className="rounded-2xl border border-blue-100 bg-gradient-to-br from-slate-50 via-blue-50/40 to-white p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[#2648E7] animate-pulse" />
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#2648E7]">
                    {currentSlide.simulationTitle} — Step Simulation
                  </span>
                </div>
                {currentSlide.simulationSteps.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setIsAutoPlaying((p) => !p)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-white border border-slate-200 text-slate-600 hover:text-[#2648E7] hover:border-blue-200 transition-colors cursor-pointer"
                  >
                    {isAutoPlaying ? <Pause size={11} /> : <Play size={11} />}
                    <span>{isAutoPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 overflow-x-auto pb-1 hide-scrollbar">
                {currentSlide.simulationSteps.map((step, idx) => {
                  const isActiveSim = idx === simStepIndex;
                  return (
                    <React.Fragment key={`${currentSlide.id}-sim-${idx}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAutoPlaying(false);
                          setSimStepIndex(idx);
                        }}
                        className={`relative flex-1 min-w-[115px] text-left p-2.5 rounded-2xl border transition-all duration-200 cursor-pointer flex sm:flex-col items-center sm:items-start gap-2.5 sm:gap-1.5 ${
                          isActiveSim
                            ? 'bg-white border-[#2648E7] shadow-md shadow-blue-500/15 scale-[1.02]'
                            : 'bg-white/80 border-slate-200/80 hover:border-blue-200 opacity-85 hover:opacity-100'
                        }`}
                      >
                        <div className="flex items-center justify-between w-auto sm:w-full gap-2">
                          <div
                            className={`size-8 rounded-xl flex items-center justify-center transition-colors ${
                              isActiveSim
                                ? 'bg-[#2648E7] text-white shadow-xs'
                                : step.highlight
                                ? 'bg-blue-100 text-[#2648E7]'
                                : 'bg-blue-50 text-[#2648E7]'
                            }`}
                          >
                            <SimIcon icon={step.icon} active={isActiveSim} />
                          </div>
                          <span
                            className={`hidden sm:inline-flex items-center justify-center size-5 rounded-full text-[10px] font-black ${
                              isActiveSim
                                ? 'bg-[#FCC300] text-[#0D1117]'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {idx + 1}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p
                            className={`text-xs font-extrabold leading-tight ${
                              isActiveSim ? 'text-[#2648E7]' : 'text-slate-800'
                            }`}
                          >
                            {step.label}
                          </p>
                          <p className="text-[11px] text-slate-500 font-medium leading-tight mt-0.5">
                            {step.sublabel}
                          </p>
                        </div>
                      </button>

                      {/* Directional Arrow Connector */}
                      {idx < currentSlide.simulationSteps.length - 1 && (
                        <div className="flex items-center justify-center shrink-0 py-0.5 sm:py-0">
                          <span
                            className={`hidden sm:inline-flex items-center justify-center size-6 rounded-full transition-all duration-200 ${
                              idx === simStepIndex
                                ? 'bg-[#2648E7] text-white translate-x-0.5 shadow-sm'
                                : 'bg-blue-100/80 text-[#2648E7]'
                            }`}
                          >
                            <ArrowRight size={13} strokeWidth={2.75} />
                          </span>
                          <span
                            className={`sm:hidden inline-flex items-center justify-center size-5 rounded-full ${
                              idx === simStepIndex
                                ? 'bg-[#2648E7] text-white'
                                : 'bg-blue-100 text-[#2648E7]'
                            }`}
                          >
                            <ArrowDown size={12} strokeWidth={2.75} />
                          </span>
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {/* ─── Plain Word How-To Steps ─── */}
            <div className="space-y-2">
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                How to do it
              </p>
              <ul className="space-y-2">
                {currentSlide.howToDo.map((line, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-xs sm:text-[13px] text-slate-700 font-semibold leading-snug">
                    <span className="mt-0.5 size-5 rounded-full bg-blue-50 border border-blue-200 text-[#2648E7] text-[11px] font-black flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Optional Tip or Direct Jump Shortcut */}
            {(currentSlide.tip || currentSlide.quickRoute) && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-2xl bg-amber-50/70 border border-amber-200/70">
                {currentSlide.tip ? (
                  <div className="flex items-start gap-2 text-xs text-amber-900 font-semibold leading-snug">
                    <Lightbulb size={15} className="text-amber-600 shrink-0 mt-0.5" />
                    <span>{currentSlide.tip}</span>
                  </div>
                ) : (
                  <span />
                )}
                {currentSlide.quickRoute && (
                  <button
                    type="button"
                    onClick={() => {
                      const dest = currentSlide.quickRoute!;
                      onClose();
                      navigate(dest);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-blue-50 text-[#2648E7] border border-blue-200 text-xs font-extrabold whitespace-nowrap shrink-0 shadow-2xs transition-colors cursor-pointer"
                  >
                    <span>{currentSlide.quickRouteLabel || 'Open Page'}</span>
                    <ExternalLink size={12} />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* ─── Bottom Slideshow Controls ─── */}
          <div className="px-4 sm:px-6 py-3.5 bg-slate-50/90 border-t border-slate-100 flex items-center justify-between gap-3">
            {/* Step Dots */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {activeSlides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSlideIndex(idx)}
                  aria-label={`Go to slide ${idx + 1}`}
                  className={`h-2 rounded-full transition-all duration-200 cursor-pointer ${
                    idx === safeIndex
                      ? 'w-6 bg-[#2648E7]'
                      : 'w-2 bg-slate-300 hover:bg-blue-300'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {safeIndex > 0 && (
                <button
                  type="button"
                  onClick={goPrev}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  <span>Back</span>
                </button>
              )}
              <button
                type="button"
                onClick={goNext}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black text-white bg-gradient-to-r from-[#2648E7] to-[#4F6DFF] hover:opacity-95 shadow-md shadow-[#2648E7]/20 transition-all active:scale-95 cursor-pointer"
              >
                <span>{isLastSlide ? 'Got it!' : 'Next'}</span>
                {!isLastSlide && <ArrowRight size={14} />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
