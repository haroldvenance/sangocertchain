import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { ThemeToggle } from '../theme-toggle';
import { SkipLink } from '../a11y';
import { useTranslation } from '../i18n';
import '../styles/home.css';

/* =========================================================
   CONFIGURATION DES IMAGES SANGOCERTCHAIN
========================================================= */

const BRAND_LOGO = '/SangoCertChain.png';
const BRAND_LOGO_FALLBACK = '/logo.jpeg';
const POLYGON_LOGO_SRC = '/polygon.png';
const POLYGON_URL = 'https://polygon.technology';

function BrandLogo({ className }: { className?: string }) {
  return (
    <img
      src={BRAND_LOGO}
      alt=""
      aria-hidden="true"
      className={className}
      width={40}
      height={40}
      decoding="async"
      onError={(event) => {
        const img = event.currentTarget;
        if (!img.src.endsWith(BRAND_LOGO_FALLBACK)) {
          img.src = BRAND_LOGO_FALLBACK;
        }
      }}
    />
  );
}

/* =========================================================
   RÉSEAUX SOCIAUX
========================================================= */

const SOCIAL = {
  linkedin: 'https://www.linkedin.com/company/sangotech',
  youtube: 'https://www.youtube.com/@sangotech',
  x: 'https://x.com/sangotech',
};

/* =========================================================
   LAYOUT PUBLIC
========================================================= */

export function PublicLayout({
  children,
  minimal = false,
}: {
  children: ReactNode;
  minimal?: boolean;
}) {
  const { t, lang, setLang } = useTranslation();
  const { me } = useAuth();
  const loc = useLocation();
  const fr = lang === 'fr';

  const [mobileOpen, setMobileOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileDropdownOpen, setMobileDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const mobileDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      const node = e.target as Node;
      if (dropdownRef.current && !dropdownRef.current.contains(node)) {
        setDropdownOpen(false);
      }
      if (mobileDropdownRef.current && !mobileDropdownRef.current.contains(node)) {
        setMobileDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
        setMobileDropdownOpen(false);
        setMobileOpen(false);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = original;
    };
  }, [mobileOpen]);

  const closeAll = () => {
    setMobileOpen(false);
    setMobileDropdownOpen(false);
    setDropdownOpen(false);
  };

  const toggleLang = () => setLang(lang === 'fr' ? 'en' : 'fr');

  return (
    <div className="pub">
      <SkipLink />

      {/* HEADER */}
      <header>
        <div className="in">
          <Link to="/" className="logo" onClick={closeAll} aria-label="SangoCertChain — Accueil">
            <BrandLogo className="lp-logo-img" />
            <span className="lp-logo-text">
              <strong>SangoCertChain</strong>
              <small>par SANGOTECH SARL</small>
            </span>
          </Link>

          <nav className="lp-nav" aria-label="Navigation principale">
            {!minimal && (
              <>
                <Link to="/#features" className="lp-nav-link">
                  {t('nav_features')}
                </Link>
                <Link to="/#how" className="lp-nav-link">
                  {t('nav_how')}
                </Link>

                <div className={`lp-dropdown${dropdownOpen ? ' open' : ''}`} ref={dropdownRef}>
                  <button
                    type="button"
                    className="lp-nav-link lp-dropdown-toggle"
                    aria-haspopup="true"
                    aria-expanded={dropdownOpen}
                    onClick={() => setDropdownOpen((v) => !v)}
                  >
                    Pour les organismes
                    <svg className="lp-nav-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                  <div className="lp-dropdown-menu" role="menu">
                    <Link to="/inscription" role="menuitem" onClick={closeAll}>
                      Créer un compte
                    </Link>
                    <Link to="/#verifier" role="menuitem" onClick={closeAll}>
                      Vérifier un document
                    </Link>
                  </div>
                </div>

                <Link to="/#pricing" className="lp-nav-link">
                  {t('nav_pricing')}
                </Link>
                <Link to="/explorer" className="lp-nav-link">
                  {t('explorerNav')}
                </Link>
              </>
            )}

            <button type="button" className="lp-nav-lang" onClick={toggleLang} aria-label={fr ? 'Changer de langue' : 'Change language'}>
              {lang.toUpperCase()}
            </button>
            <ThemeToggle compact />
          </nav>

          <div className="lp-nav-actions">
            {loc.pathname.startsWith('/espace') ? null : <>
              <Link to="/espace/connexion" className="lp-nav-login">{fr ? 'Espace bénéficiaire' : 'Beneficiary space'}</Link>
              {me ? (
              <Link to="/app" className="lp-nav-cta">
                {fr ? 'Mon espace' : 'My workspace'}
              </Link>
            ) : (
              <div className="lp-desktop-auth">
                {loc.pathname !== '/connexion' && (
                  <Link to="/connexion" className="lp-nav-login">
                    Se connecter
                  </Link>
                )}
                {loc.pathname !== '/inscription' && (
                  <Link to="/inscription" className="lp-nav-cta">
                    Créer un compte
                  </Link>
                )}
              </div>
            )}</>}

            <button
              type="button"
              className="lp-burger"
              aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
              aria-expanded={mobileOpen}
              aria-controls="lp-mobile-menu"
              onClick={() => setMobileOpen((v) => !v)}
            >
              {mobileOpen ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M6 18L18 6" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                  <path d="M3 6h18M3 12h18M3 18h18" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* DRAWER MOBILE */}
      <nav
        className={`lp-mobile-menu${mobileOpen ? ' open' : ''}`}
        id="lp-mobile-menu"
        aria-label="Menu mobile"
        aria-hidden={!mobileOpen}
      >
        {!minimal && (
          <>
            <Link to="/#features" className="lp-nav-link" onClick={closeAll}>
              {t('nav_features')}
            </Link>
            <Link to="/#how" className="lp-nav-link" onClick={closeAll}>
              {t('nav_how')}
            </Link>

            <div className={`lp-dropdown${mobileDropdownOpen ? ' open' : ''}`} ref={mobileDropdownRef}>
              <button
                type="button"
                className="lp-dropdown-toggle"
                aria-haspopup="true"
                aria-expanded={mobileDropdownOpen}
                onClick={() => setMobileDropdownOpen((v) => !v)}
              >
                Pour les organismes
                <svg className="lp-nav-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              <div className="lp-dropdown-menu">
                <Link to="/inscription" onClick={closeAll}>
                  Créer un compte
                </Link>
                <Link to="/#verifier" onClick={closeAll}>
                  Vérifier un document
                </Link>
              </div>
            </div>

            <Link to="/#pricing" className="lp-nav-link" onClick={closeAll}>
              {t('nav_pricing')}
            </Link>
            <Link to="/explorer" className="lp-nav-link" onClick={closeAll}>
              {t('explorerNav')}
            </Link>
          </>
        )}

        <button type="button" className="lp-nav-lang" onClick={toggleLang} aria-label={fr ? 'Changer de langue' : 'Change language'}>
          {lang.toUpperCase()}
        </button>

        {/* Boutons d'authentification Mobile */}
        {!me && (
          <div className="lp-mobile-auth">
            {loc.pathname !== '/connexion' && (
              <Link to="/connexion" className="btn secondary block" onClick={closeAll}>
                Se connecter
              </Link>
            )}
            {loc.pathname !== '/inscription' && (
              <Link to="/inscription" className="btn block" onClick={closeAll}>
                Créer un compte
              </Link>
            )}
          </div>
        )}
        {!loc.pathname.startsWith('/espace') && (
          <Link to="/espace/connexion" className="btn secondary block" onClick={closeAll}>
            {fr ? 'Espace bénéficiaire' : 'Beneficiary space'}
          </Link>
        )}
      </nav>

      <main id="main-content" tabIndex={-1}>
        {children}
      </main>

      {/* FOOTER RICHE */}
      <footer className="lp-footer-rich">
        <div className="lp-in wide">
          <div className="lp-footer-grid">
            
            {/* Colonne 1 : Marque */}
            <div className="lp-footer-brand-col">
              <Link to="/" className="lp-footer-logo">
                <BrandLogo />
                <div className="txt">
                  <strong>SangoCertChain</strong>
                  <small>par SANGOTECH SARL</small>
                </div>
              </Link>
              <p className="lp-footer-desc">
                SangoCertChain — un service de SANGOTECH SARL,<br />
                Douala, Cameroun
              </p>
              <p className="lp-footer-tags">
                Émettre • Vérifier • Sécuriser • Valoriser
              </p>
            </div>

            {/* Colonne 2 : Solution */}
            <div className="lp-footer-col">
              <h4>Solution</h4>
              <Link to="/#features">Fonctionnalités</Link>
              <Link to="/#how">Comment ça marche</Link>
              <Link to="/#pricing">Tarifs</Link>
            </div>

            {/* Colonne 3 : Ressources */}
            <div className="lp-footer-col">
              <h4>Ressources</h4>
              <Link to="/explorer">Explorateur</Link>
              <Link to="/#verifier">Vérifier un certificat</Link>
              <Link to="/#faq">FAQ</Link>
            </div>

            {/* Colonne 4 : Entreprise */}
            <div className="lp-footer-col">
              <h4>Entreprise</h4>
              <a href="https://sangotech.net" target="_blank" rel="noopener noreferrer">À propos de SANGOTECH</a>
              <Link to="/contact">Contact</Link>
              <Link to="/inscription">Créer un compte</Link>
              <Link to="/connexion">Se connecter</Link>
              <Link to="/espace">Espace bénéficiaire</Link>
            </div>

            {/* Colonne 5 : Réseaux */}
            <div className="lp-footer-col">
              <h4>Suivez-nous</h4>
              <div className="lp-footer-socials">
                <a href={SOCIAL.linkedin} target="_blank" rel="noopener noreferrer" aria-label="LinkedIn">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/></svg>
                </a>
                <a href={SOCIAL.youtube} target="_blank" rel="noopener noreferrer" aria-label="YouTube">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>
                </a>
                <a href={SOCIAL.x} target="_blank" rel="noopener noreferrer" aria-label="X (Twitter)">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
                </a>
              </div>
            </div>
          </div>

          <div className="lp-footer-bottom">
            <p>© {new Date().getFullYear()} SANGOTECH SARL — Tous droits réservés.</p>
            <div className="lp-footer-legal">
              <Link to="/mentions-legales">Mentions légales</Link>
              <Link to="/cgu">Conditions d'utilisation</Link>
              <Link to="/confidentialite">Politique de confidentialité</Link>
            </div>
            <a className="lp-footer-polygon" href={POLYGON_URL} target="_blank" rel="noopener noreferrer" aria-label="Propulsé par Polygon">
              <img
                src={POLYGON_LOGO_SRC}
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
              <span>Propulsé par Polygon</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
