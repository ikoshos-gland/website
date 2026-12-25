import React, { useState, useEffect, lazy, Suspense } from 'react';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import Loader from './components/Loader';
import CosmicNeuralBackground from './components/CosmicNeuralBackground';
import AxonThread from './components/AxonThread';

// Lazy load below-the-fold components for better initial load
const MyStory = lazy(() => import('./components/MyStory'));
const FilterBar = lazy(() => import('./components/FilterBar'));
const CaseStudies = lazy(() => import('./components/CaseStudies'));
const AskExM = lazy(() => import('./components/AskExM'));
const Publications = lazy(() => import('./components/Philosophy'));
const Testimonials = lazy(() => import('./components/Testimonials'));
const Footer = lazy(() => import('./components/Footer'));
const HomeBlog = lazy(() => import('./components/HomeBlog'));
// Lazy: pulls the react-markdown / remark-gfm stack out of the entry chunk
const ChatWidget = lazy(() => import('./components/ChatWidget'));

// Coming back from the blog does not play the opening again.
let seenOnce = false;

function App() {
  const [isLoading, setIsLoading] = useState(!seenOnce);
  const [loaderGone, setLoaderGone] = useState(seenOnce);
  const [isChatOpen, setIsChatOpen] = useState(false);
  // Defer mounting the chat (and its markdown chunk) until the user first opens it
  const [chatMounted, setChatMounted] = useState(false);

  useEffect(() => {
    if (seenOnce) return;
    let cancelled = false;
    const after = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
    const scene = new Promise<void>(r => window.addEventListener('hero-ready', () => r(), { once: true }));

    // The neuron gets a moment to grow; then the page opens as soon as the fonts
    // and the hero scene are there, and after 2.6 s in any case.
    Promise.all([
      after(1100),
      Promise.race([Promise.all([document.fonts.ready, scene]), after(2600)]),
    ]).then(() => {
      if (cancelled) return;
      seenOnce = true;
      setIsLoading(false);
    });

    return () => { cancelled = true; };
  }, []);

  return (
    <>
      {/* Loader overlay */}
      {!loaderGone && <Loader open={!isLoading} onGone={() => setLoaderGone(true)} />}

      {/* Main content - mounted immediately but hidden until loading done */}
      <div
        className="w-full min-h-screen bg-black relative overflow-x-clip text-[#A1A1A6]"
        style={{
          opacity: isLoading ? 0 : 1,
          visibility: isLoading ? 'hidden' : 'visible',
          transition: 'opacity 0.3s ease-out'
        }}
      >
        <Navbar onChatClick={() => { setChatMounted(true); setIsChatOpen(true); }} />
        <main className="w-full mt-20">
          <Hero />
          <div className="relative isolate bg-black">
            <CosmicNeuralBackground />
            <AxonThread />
            <div className="relative z-10" data-axon-sections>
              <Suspense fallback={<div className="min-h-[200px]" />}>
                <MyStory />
                <Publications />
                <AskExM />
                <FilterBar />
                <CaseStudies />
                <Testimonials />
                <HomeBlog onChatClick={() => { setChatMounted(true); setIsChatOpen(true); }} />
                <Footer />
              </Suspense>
            </div>
          </div>
        </main>
      </div>
      {chatMounted && (
        <Suspense fallback={null}>
          <ChatWidget isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

export default App;
