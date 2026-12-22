import { useState, type ReactElement, type ReactNode, type SVGProps } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation, type DictKey } from '../i18n';
import { VerifyForm } from './verify-form';

/* =========================================================
   LOGO
========================================================= */
const BRAND_LOGO = '/SangoCertChain.png';
const BRAND_LOGO_FALLBACK = '/logo.jpeg';

function BrandLogo({ className }: { className?: string }) {
  return (
    <img
      src={BRAND_LOGO}
      alt=""
      aria-hidden="true"
      className={className}
      width={48}
      height={48}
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
   ICÔNES SVG
========================================================= */
function Ico({ children, ...rest }: { children: ReactNode } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

const SVG = {
  doc: <Ico><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><path d="M16 13H8M16 17H8M10 9H8" /></Ico>,
  layers: <Ico><polygon points="12 2 2 7 12 12 22 7 12 2" /><polyline points="2 17 12 22 22 17" /><polyline points="2 12 12 17 22 12" /></Ico>,
  qr: <Ico><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14h1M14 20h1M18 20h3v1M20 17v0" /></Ico>,
  shield: <Ico><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></Ico>,
  shieldX: <Ico><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m14.5 9.5-5 5M9.5 9.5l5 5" /></Ico>,
  wallet: <Ico><path d="M20 12V8H6a2 2 0 0 1 0-4h12v4" /><path d="M4 6v12a2 2 0 0 0 2 2h14v-4" /><path d="M18 12a2 2 0 0 0 0 4h4v-4z" /></Ico>,
  rocket: <Ico><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" /><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" /><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" /><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" /></Ico>,
  award: <Ico><circle cx="12" cy="8" r="6" /><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" /></Ico>,
  landmark: <Ico><line x1="3" x2="21" y1="22" y2="22" /><line x1="6" x2="6" y1="18" y2="11" /><line x1="10" x2="10" y1="18" y2="11" /><line x1="14" x2="14" y1="18" y2="11" /><line x1="18" x2="18" y1="18" y2="11" /><polygon points="12 2 20 7 4 7" /></Ico>,
  school: <Ico><path d="M22 10v6M2 10l10-5 10 5-10 5z" /><path d="M6 12v5c3 3 9 3 12 0v-5" /></Ico>,
  building: <Ico><path d="M3 22h18" /><path d="M6 18V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v14" /><path d="M10 6h4M10 10h4M10 14h4" /></Ico>,
  briefcase: <Ico><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /></Ico>,
  lock: <Ico><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></Ico>,
  cubes: <Ico><path d="M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42Z" /><path d="m7 16.5-4.74-2.85" /><path d="m7 16.5 5-3" /><path d="M7 16.5v5.17" /><path d="M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3Z" /><path d="m17 16.5-5-3" /><path d="m17 16.5 4.74-2.85" /><path d="M17 16.5v5.17" /><path d="M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8Z" /><path d="M12 8 7.26 5.15" /><path d="m12 8 4.74-2.85" /><path d="M12 13.5V8" /></Ico>,
  userPlus: <Ico><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><line x1="19" x2="19" y1="8" y2="14" /><line x1="22" x2="16" y1="11" y2="11" /></Ico>,
  check: <Ico strokeWidth={3}><path d="M20 6 9 17l-5-5" /></Ico>,
  grid: <Ico><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></Ico>,
  users: <Ico><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></Ico>,
  upload: <Ico><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" x2="12" y1="3" y2="15" /></Ico>,
  card: <Ico><rect width="20" height="14" x="2" y="5" rx="2" /><line x1="2" x2="22" y1="10" y2="10" /></Ico>,
  sliders: <Ico><line x1="4" x2="20" y1="7" y2="7" /><line x1="4" x2="20" y1="17" y2="17" /><circle cx="9" cy="7" r="2" fill="currentColor" /><circle cx="15" cy="17" r="2" fill="currentColor" /></Ico>,
  clock: <Ico><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></Ico>,
  coins: <Ico><circle cx="8" cy="8" r="6" /><path d="M18.09 10.37A6 6 0 1 1 10.34 18" /><path d="M7 6h1v4" /></Ico>,
  external: <Ico><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></Ico>,
  mail: <Ico><rect width="20" height="16" x="2" y="4" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></Ico>,
  arrow: <Ico><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></Ico>,
};

/* =========================================================
   HELPERS
========================================================= */
function AccentTitle({ text, accents, className = '' }: { text: string; accents: string[]; className?: string }) {
  const lower = text.toLowerCase();
  for (const a of accents) {
    const i = lower.indexOf(a.toLowerCase());
    if (i >= 0) {
      return (
        <h2 className={`lp-title ${className}`.trim()}>
          {text.slice(0, i)}
          <span className="acc">{text.slice(i, i + a.length)}</span>
          {text.slice(i + a.length)}
        </h2>
      );
    }
  }
  return <h2 className={`lp-title ${className}`.trim()}>{text}</h2>;
}

const QR_N = 25;
const QR_PATH = (() => {
  const m: boolean[][] = Array.from({ length: QR_N }, () => Array<boolean>(QR_N).fill(false));
  let seed = 11;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let y = 0; y < QR_N; y++) for (let x = 0; x < QR_N; x++) m[y][x] = rnd() > 0.5;
  const finder = (ox: number, oy: number) => {
    for (let dy = -1; dy <= 7; dy++) for (let dx = -1; dx <= 7; dx++) {
      const x = ox + dx, y = oy + dy;
      if (x < 0 || y < 0 || x >= QR_N || y >= QR_N) continue;
      const inside = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
      const ring = dx === 0 || dx === 6 || dy === 0 || dy === 6;
      const core = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
      m[y][x] = inside && (ring || core);
    }
  };
  finder(0, 0); finder(QR_N - 7, 0); finder(0, QR_N - 7);
  let d = '';
  for (let y = 0; y < QR_N; y++) for (let x = 0; x < QR_N; x++) if (m[y][x]) d += `M${x} ${y}h1v1h-1z`;
  return d;
})();

function Qr({ className }: { className?: string }) {
  return <svg className={className} viewBox={`0 0 ${QR_N} ${QR_N}`} shapeRendering="crispEdges" aria-hidden="true"><path d={QR_PATH} fill="currentColor" /></svg>;
}

function Cube({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const w = r * 0.87;
  const p = (pts: [number, number][]) => pts.map(([x, y]) => `${x},${y}`).join(' ');
  return (
    <g>
      <polygon points={p([[cx, cy - r], [cx + w, cy - r / 2], [cx, cy], [cx - w, cy - r / 2]])} fill="#C4B5FD" />
      <polygon points={p([[cx - w, cy - r / 2], [cx, cy], [cx, cy + r], [cx - w, cy + r / 2]])} fill="#7C3AED" />
      <polygon points={p([[cx + w, cy - r / 2], [cx, cy], [cx, cy + r], [cx + w, cy + r / 2]])} fill="#5B21B6" />
    </g>
  );
}

function BigShield() {
  return (
    <svg viewBox="0 0 120 130" aria-hidden="true" className="lp-big-shield">
      <defs>
        <linearGradient id="lpShieldG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4ADE80" />
          <stop offset="1" stopColor="#16A34A" />
        </linearGradient>
      </defs>
      <path d="M60 6 106 22v34c0 31-19 55-46 68C33 111 14 87 14 56V22z" fill="#DCFCE7" stroke="#86EFAC" strokeWidth="3" />
      <path d="M60 18 96 30v26c0 24-14 43-36 54-22-11-36-30-36-54V30z" fill="url(#lpShieldG)" />
      <path d="m42 62 13 13 25-27" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* =========================================================
   HERO
========================================================= */
export function HeroSection() {
  const { t } = useTranslation();

  return (
    <section className="lp-hero">
      <div className="lp-in lp-hero-grid">
        <div className="lp-hero-content">
          <h1>
            La fin des faux diplômes.
            <br />
            <span className="gradient">La confiance absolue.</span>
          </h1>
          <p className="lp-sub">
            Émettez et vérifiez des attestations numériques infalsifiables 
            en quelques secondes. Protégez la valeur de vos formations grâce 
            à la technologie blockchain.
          </p>

          <div className="lp-cta-row">
            <Link to="/inscription" className="btn">
              {SVG.userPlus}
              Commencer gratuitement
            </Link>
            <a href="#verifier" className="btn secondary">
              {SVG.qr}
              Vérifier un document
            </a>
          </div>

          <ul className="lp-trust">
            <li>Vérification instantanée</li>
            <li>Zéro faux diplôme possible</li>
            <li>Données 100% sécurisées</li>
          </ul>
        </div>

        <div className="lp-hero-visual" aria-hidden="true">
          <div className="lp-stage">
            <div className="lp-stage-glow" />

            <svg className="lp-hex" viewBox="0 0 170 140">
              <g stroke="#A78BFA" strokeWidth="1.5" fill="none">
                <line x1="85" y1="30" x2="38" y2="62" />
                <line x1="85" y1="30" x2="132" y2="62" />
                <line x1="38" y1="62" x2="85" y2="108" />
                <line x1="132" y1="62" x2="85" y2="108" />
              </g>
              <Cube cx={85} cy={28} r={22} />
              <Cube cx={36} cy={66} r={19} />
              <Cube cx={134} cy={66} r={19} />
              <Cube cx={85} cy={106} r={17} />
            </svg>

            <div className="lp-cert">
              <i className="corner tl" />
              <i className="corner br" />
              <div className="lp-cert-brand">
                <BrandLogo />
                <span>SangoCertChain</span>
              </div>
              <h5>ATTESTATION DE FORMATION</h5>
              <p className="lp-mock-label">Cette attestation est décernée à</p>
              <p className="lp-mock-name">Jean Dupont</p>
              <p className="lp-mock-label">Pour la réussite de la formation</p>
              <p className="lp-mock-course">Gestion de projet</p>
              <p className="lp-mock-date">Du 10 au 20 octobre 2026</p>
              <div className="lp-mock-footer">
                <svg className="lp-mock-sig" viewBox="0 0 90 34">
                  <path d="M4 26c8-14 14-20 18-16s-8 16-2 14 12-12 16-10-6 10-2 9 10-6 14-8 8 2 16-1" fill="none" stroke="#4C1D95" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                <Qr className="lp-mock-qr" />
              </div>
            </div>

            <div className="lp-phone">
              <div className="lp-phone-screen">
                <span className="lp-phone-label">Scanner le QR Code</span>
                <div className="lp-scan">
                  <Qr className="lp-scan-qr" />
                  <i className="c c1" /><i className="c c2" /><i className="c c3" /><i className="c c4" />
                  <i className="line" />
                </div>
              </div>
            </div>

            <div className="lp-verify-mock">
              <div className="lp-verify-mock-head">
                {SVG.shield}
                <span>Vérification SangoCertChain</span>
              </div>
              <div className="lp-verify-check">{SVG.check}</div>
              <strong>Document authentique</strong>
              <div className="lp-verify-rows">
                <div><span>ID :</span><b>SCC-2026-000184</b></div>
                <div><span>Émetteur :</span><b>SANGOTECH SARL</b></div>
                <div><span>Statut :</span><b className="lp-green">Valide</b></div>
                <div><span>Blockchain :</span><b className="lp-green">✓ Confirmée</b></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   BANDEAU AUDIENCES
========================================================= */
export function AudienceBarSection() {
  const { t } = useTranslation();
  const items: { key: DictKey; icon: ReactElement }[] = [
    { key: 'audience_bar_1', icon: SVG.school },
    { key: 'audience_bar_2', icon: SVG.building },
    { key: 'audience_bar_3', icon: SVG.briefcase },
    { key: 'audience_bar_4', icon: SVG.award },
  ];

  return (
    <div id="audiences" className="lp-audience-bar">
      <div className="lp-in lp-audience-inner">
        <span className="label">{t('solution_adapted')}</span>
        {items.map((it) => (
          <span key={it.key} className="item">
            <span className="ico">{it.icon}</span>
            {t(it.key)}
          </span>
        ))}
      </div>
    </div>
  );
}

/* =========================================================
   VÉRIFICATION
========================================================= */
export function VerifySection() {
  const { t, lang } = useTranslation();
  const fr = lang === 'fr';

  return (
    <section id="verifier" className="lp-section">
      <div className="lp-in">
        <div className="lp-verify-wrap">
          <div className="lp-verify-left">
            <h2 className="lp-title left">{t('verify_title_new')}</h2>
            <p className="lp-lead-left">{t('verify_sub_new')}</p>
            <div className="lp-verify-form">
              <VerifyForm />
            </div>
          </div>
          <div className="lp-doc-preview">
            <div className="lp-doc-main">
              <div className="lp-doc-head">
                <span className="dot">{SVG.check}</span>
                <div>
                  <strong>{t('doc_authentic_title')}</strong>
                  <small>
                    {fr
                      ? 'Ce certificat est valide et enregistré sur la blockchain.'
                      : 'This certificate is valid and recorded on the blockchain.'}
                  </small>
                </div>
              </div>
              <div className="lp-doc-rows">
                <div><span>{t('doc_row_id')}</span><b>SCC-2026-000184</b></div>
                <div><span>{t('doc_row_emetteur')}</span><b>SANGOTECH SARL</b></div>
                <div><span>{t('doc_row_type')}</span><b>{fr ? 'Attestation de formation' : 'Training certificate'}</b></div>
                <div><span>{t('doc_row_date')}</span><b>{fr ? '20 oct. 2026' : 'Oct 20, 2026'}</b></div>
                <div><span>{t('doc_row_preuve')}</span><Link to="/explorer" className="lp-doc-link">{fr ? "Voir sur l'explorer" : 'View on explorer'}{SVG.external}</Link></div>
              </div>
            </div>
            <BigShield />
          </div>
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   COMMENT ÇA MARCHE
========================================================= */
export function HowItWorksSection() {
  const { t } = useTranslation();
  const steps: { title: DictKey; text: DictKey; icon: ReactElement }[] = [
    { title: 'how_s1_title', text: 'how_s1_text', icon: SVG.doc },
    { title: 'how_s2_title', text: 'how_s2_text', icon: SVG.cubes },
    { title: 'how_s3_title', text: 'how_s3_text', icon: SVG.qr },
  ];

  return (
    <section id="how" className="lp-section">
      <div className="lp-in">
        <AccentTitle text={t('how_title_new')} accents={['tout est simple', 'everything is simple', "it's simple", 'made simple']} />
        <ol className="lp-steps">
          {steps.map((s, i) => (
            <li key={s.title}>
              <span className="num">{i + 1}</span>
              <span className="ico">{s.icon}</span>
              <div>
                <h3>{t(s.title)}</h3>
                <p>{t(s.text)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* =========================================================
   DASHBOARD PREVIEW
========================================================= */
export function DashboardPreviewSection() {
  const { t } = useTranslation();
  const benefits: DictKey[] = ['dashboard_b1', 'dashboard_b2', 'dashboard_b3', 'dashboard_b4'];
  const nav = [
    { label: 'Tableau de bord', icon: SVG.grid, active: true },
    { label: 'Certificats', icon: SVG.doc },
    { label: 'Bénéficiaires', icon: SVG.users },
    { label: 'Émission en masse', icon: SVG.upload },
    { label: 'Équipe', icon: SVG.users },
    { label: 'Crédits & Facturation', icon: SVG.card },
    { label: 'Paramètres', icon: SVG.sliders },
  ];
  const stats = [
    { v: '128', l: 'Certificats émis', c: 'green', icon: SVG.doc },
    { v: '96', l: 'Bénéficiaires', c: 'violet', icon: SVG.users },
    { v: '250', l: 'Crédits dispo', c: 'blue', icon: SVG.coins },
    { v: '3', l: 'En attente', c: 'orange', icon: SVG.clock },
  ];
  const rows = [
    ['Jean Dupont', 'Gestion de projet', '20 oct. 2026'],
    ['Marie Kouam', 'Excel avancé', '19 oct. 2026'],
    ['Paul Ndom', "Management d'équipe", '18 oct. 2026'],
  ];

  return (
    <section className="lp-section lp-dash-sec">
      <div className="lp-in">
        <div className="lp-dashboard-layout">
          <div className="lp-dashboard-mock" aria-hidden="true">
            <div className="lp-dashboard-side">
              <div className="brand"><BrandLogo /><span>SangoCertChain</span></div>
              {nav.map((n) => (
                <div key={n.label} className={`nav-item${n.active ? ' active' : ''}`}>
                  {n.icon}{n.label}
                </div>
              ))}
            </div>
            <div className="lp-dashboard-body">
              <h6>Tableau de bord</h6>
              <small>Bienvenue, SANGOTECH SARL</small>
              <div className="lp-dash-stats">
                {stats.map((s) => (
                  <div key={s.l} className={`lp-dash-stat ${s.c}`}>
                    <span className="si">{s.icon}</span>
                    <div><b>{s.v}</b><span>{s.l}</span></div>
                  </div>
                ))}
              </div>
              <div className="lp-dash-table">
                <p className="cap">Derniers certificats émis</p>
                <div className="row head"><span>Bénéficiaire</span><span>Intitulé</span><span>Date</span><span>Statut</span></div>
                {rows.map((r) => (
                  <div className="row" key={r[0]}>
                    <span>{r[0]}</span><span>{r[1]}</span><span>{r[2]}</span>
                    <span><em className="pill">Valide</em></span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="lp-dashboard-text">
            <AccentTitle className="left" text={t('dashboard_title')} accents={['au même endroit', 'in one place']} />
            <p className="lp-lead-left">{t('dashboard_sub')}</p>
            <ul>{benefits.map((k) => <li key={k}>{t(k)}</li>)}</ul>
            <Link to="/inscription" className="btn">{SVG.arrow}{t('dashboard_cta')}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   FEATURES
========================================================= */
export function FeaturesSection() {
  const { t } = useTranslation();
  const items: { title: DictKey; desc: DictKey; icon: ReactElement }[] = [
    { title: 'feat2_emission_t', desc: 'feat2_emission_d', icon: SVG.layers },
    { title: 'feat2_modeles_t', desc: 'feat2_modeles_d', icon: SVG.doc },
    { title: 'feat2_qr_t', desc: 'feat2_qr_d', icon: SVG.qr },
    { title: 'feat2_empreinte_t', desc: 'feat2_empreinte_d', icon: SVG.shield },
    { title: 'feat2_revocation_t', desc: 'feat2_revocation_d', icon: SVG.shieldX },
    { title: 'feat2_portefeuille_t', desc: 'feat2_portefeuille_d', icon: SVG.wallet },
  ];

  return (
    <section id="features" className="lp-section">
      <div className="lp-in">
        <AccentTitle text={t('features_title_new')} accents={['vos besoins', 'your needs']} />
        <div className="lp-features-grid">
          {items.map((it) => (
            <div key={it.title} className="lp-feature-card">
              <div className="ico">{it.icon}</div>
              <div>
                <h3>{t(it.title)}</h3>
                <p>{t(it.desc)}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   SÉCURITÉ
========================================================= */
export function SecuritySection() {
  const { t } = useTranslation();
  const titleLines = t('security_title_new').split(/(?<=[.!])\s+/);

  return (
    <section className="lp-section lp-section-tight">
      <div className="lp-in wide">
        <div className="lp-security-dark">
          <div className="lp-security-text">
            <h2>{titleLines.map((line, i) => <span key={i}>{line}{i < titleLines.length - 1 && <br />}</span>)}</h2>
            <p className="lead">{t('security_sub_new')}</p>
          </div>
          <div className="lp-security-cards">
            <div className="card-white">
              <span className="pdf-ico">PDF</span>
              <div>
                <div className="head">{t('sec_doc_title')}</div>
                <ul><li>Certificat (PDF)</li><li>Infos bénéficiaire</li><li>Détails formation</li></ul>
              </div>
            </div>
            <div className="mid" aria-hidden="true">
              <span className="arrow">→</span><span className="lock">{SVG.lock}</span><span className="arrow">→</span>
            </div>
            <div className="card-white">
              <span className="chain-ico">{SVG.cubes}</span>
              <div>
                <div className="head">{t('sec_chain_title')}</div>
                <ul><li>Empreinte (SHA-256)</li><li>ID unique</li><li>Événements de vie</li></ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   TARIFS
========================================================= */
export function PricingSection() {
  const { t } = useTranslation();
  const plans: any[] = [
    { key: 'free', nameKey: 'pricing2_free_name', descKey: 'pricing2_free_desc', features: ['pricing2_free_f1', 'pricing2_free_f2', 'pricing2_free_f3'], ctaKey: 'pricing2_free_cta', ctaLink: '/inscription', ctaStyle: 'btn green block', icon: SVG.rocket },
    { key: 'pro', nameKey: 'pricing2_pro_name', descKey: 'pricing2_pro_desc', features: ['pricing2_pro_f1', 'pricing2_pro_f2', 'pricing2_pro_f3', 'pricing2_pro_f4'], ctaKey: 'pricing2_pro_cta', ctaLink: '/inscription', ctaStyle: 'btn block', icon: SVG.award },
    { key: 'org', nameKey: 'pricing2_org_name', descKey: 'pricing2_org_desc', features: ['pricing2_org_f1', 'pricing2_org_f2', 'pricing2_org_f3', 'pricing2_org_f4'], ctaKey: 'pricing2_org_cta', ctaLink: 'mailto:contact@sangotech.net', ctaStyle: 'btn block', icon: SVG.landmark },
  ];

  return (
    <section id="pricing" className="lp-section lp-section-tight">
      <div className="lp-in">
        <AccentTitle text={t('pricing2_title')} accents={['chaque organisme', 'every organization', 'every organisation']} />
        <div className="lp-pricing-grid">
          {plans.map((p) => (
            <div key={p.key} className={`lp-price-card ${p.key}`}>
              <div className="lp-price-head">
                <span className="ico">{p.icon}</span>
                <div>
                  <h3>{t(p.nameKey)}</h3>
                  <p className="desc">{t(p.descKey)}</p>
                </div>
              </div>
              <ul>{p.features.map((f: any) => <li key={f}>{t(f)}</li>)}</ul>
              {p.ctaLink.startsWith('mailto') ? (
                <a href={p.ctaLink} className={p.ctaStyle}>{t(p.ctaKey)}</a>
              ) : (
                <Link to={p.ctaLink} className={p.ctaStyle}>{t(p.ctaKey)}</Link>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   CTA FINAL
========================================================= */
export function FinalCtaSection() {
  const { t } = useTranslation();
  return (
    <section className="lp-section lp-section-tight">
      <div className="lp-in wide">
        <div className="lp-final">
          <div className="lp-final-badge" aria-hidden="true">
            <svg viewBox="0 0 80 80">
              <path d="M40 4 70 20v28L40 76 10 48V20z" fill="#22C55E" stroke="#86EFAC" strokeWidth="3" />
              <path d="m26 40 10 10 18-20" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="lp-final-text">
            <h2>{t('final_title_new')}</h2>
            <p>{t('final_sub_new')}</p>
          </div>
          <div className="lp-cta-row">
            <Link to="/inscription" className="btn">{SVG.userPlus}{t('final_btn')}</Link>
            <a href="mailto:contact@sangotech.net" className="btn secondary">{SVG.mail}{t('final_advisor')}</a>
          </div>
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   FAQ (Design corrigé avec accordéon moderne)
========================================================= */
export function FaqSection() {
  const { t } = useTranslation();
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const faqs: { q: DictKey; a: DictKey }[] = [
    { q: 'faq_q1', a: 'faq_a1' }, { q: 'faq_q2', a: 'faq_a2' }, { q: 'faq_q3', a: 'faq_a3' },
    { q: 'faq_q4', a: 'faq_a4' }, { q: 'faq_q5', a: 'faq_a5' }, { q: 'faq_q6', a: 'faq_a6' },
    { q: 'faq_q7', a: 'faq_a7' },
  ];

  return (
    <section id="faq" className="lp-section lp-faq">
      <div className="lp-in">
        <div className="lp-faq-grid">
          <div>
            <h2 className="lp-title left">{t('faq_title')}</h2>
            <p className="lp-lead-left">{t('faq_sub')}</p>
          </div>
          <div className="lp-faq-list">
            {faqs.map((f, index) => {
              const isOpen = openIndex === index;
              return (
                <div key={f.q} className={`lp-faq-item ${isOpen ? 'is-open' : ''}`}>
                  <button 
                    className="lp-faq-btn" 
                    onClick={() => setOpenIndex(isOpen ? null : index)}
                    aria-expanded={isOpen}
                  >
                    <span className="lp-faq-q">{t(f.q)}</span>
                    <span className="lp-faq-icon">{isOpen ? '−' : '+'}</span>
                  </button>
                  <div className="lp-faq-answer" style={{ maxHeight: isOpen ? '200px' : '0' }}>
                    <div className="lp-faq-a-inner"><p>{t(f.a)}</p></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}