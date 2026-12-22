import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import '../styles/home.css';
import {
  AudienceBarSection,
  DashboardPreviewSection,
  FaqSection,
  FeaturesSection,
  FinalCtaSection,
  HeroSection,
  HowItWorksSection,
  PricingSection,
  SecuritySection,
  VerifySection,
} from './home-sections';

export function HomePage() {
  const location = useLocation();

  // Scroll vers une ancre (#verifier, #features, #how, #pricing, #audiences)
  useEffect(() => {
    const hash = location.hash.replace('#', '');
    if (!hash) {
      window.scrollTo({ top: 0 });
      return;
    }
    const el = document.getElementById(hash);
    if (el) {
      const id = window.setTimeout(
        () => el.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        60,
      );
      return () => window.clearTimeout(id);
    }
  }, [location.hash, location.key]);

  return (
    <div className="lp">
      <HeroSection />
      <AudienceBarSection />
      <VerifySection />
      <HowItWorksSection />
      <DashboardPreviewSection />
      <FeaturesSection />
      <SecuritySection />
      <PricingSection />
      <FinalCtaSection />
      <FaqSection />
    </div>
  );
}