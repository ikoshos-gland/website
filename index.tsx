import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import App from './App';
import { LanguageProvider } from './i18n/LanguageContext';
import './index.css';
import PageBoundary from './components/PageBoundary';

// A tab left open across a deploy asks for files that no longer exist.
// Load the new version, but never twice in a row.
window.addEventListener('vite:preloadError', (e) => {
  try {
    if (Date.now() - Number(sessionStorage.getItem('reloaded-at') || 0) < 30000) return;
    sessionStorage.setItem('reloaded-at', String(Date.now()));
  } catch { return; }
  e.preventDefault();
  window.location.reload();
});

const BlogIndex = lazy(() => import('./blog/BlogIndex'));
const BlogPost = lazy(() => import('./blog/BlogPost'));
const ThesisHub = lazy(() => import('./blog/ThesisHub'));
const CvPage = lazy(() => import('./cv/CvPage'));
const LsdViewerPage = lazy(() => import('./viewer/LsdViewerPage'));

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <LanguageProvider>
      <BrowserRouter>
        <PageBoundary>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<App />} />
            <Route path="/blog" element={<BlogIndex />} />
            <Route path="/blog/:slug" element={<BlogPost />} />
            <Route path="/thesis" element={<ThesisHub />} />
            <Route path="/thesis/viewer" element={<LsdViewerPage />} />
            <Route path="/cv" element={<CvPage />} />
          </Routes>
        </Suspense>
        </PageBoundary>
      </BrowserRouter>
    </LanguageProvider>
  </React.StrictMode>
);