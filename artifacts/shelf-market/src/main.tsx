import { createRoot } from 'react-dom/client';

import App from './App';
import { ErrorBoundary } from '@/components/error-boundary';
import { installErrorReporting } from '@/lib/report-error';
import { initI18n } from '@/i18n';

import './index.css';

installErrorReporting();

// The chosen language's words load before the first paint, so nothing flashes in English.
void initI18n().then(() => createRoot(document.getElementById('root')!, {
  // Keeps caught errors off reportError(), which would raise the dev overlay.
  onCaughtError: (error, errorInfo) => {
    console.error(error, errorInfo.componentStack);
  },
}).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
));
