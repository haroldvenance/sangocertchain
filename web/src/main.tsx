import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-ext-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-700.css';
import './styles.css';

import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ErrorBoundary, OfflineBanner } from './error-boundary';
import { Toaster } from './ui/overlay';
import { RouteFocus } from './a11y';
import { initTheme } from './theme';
import { I18nProvider } from './i18n';

initTheme();

const root = document.getElementById('root')!;
const app = (
  <StrictMode>
    <ErrorBoundary>
      <I18nProvider>
        <OfflineBanner />
        <BrowserRouter>
          <RouteFocus />
          <App />
          <Toaster />
        </BrowserRouter>
      </I18nProvider>
    </ErrorBoundary>
  </StrictMode>
);

if (root.getAttribute('data-prerendered') === 'true') hydrateRoot(root, app);
else createRoot(root).render(app);
