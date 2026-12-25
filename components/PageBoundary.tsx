import React from 'react';

// If a page cannot be shown, say so and offer a reload instead of going blank.
const texts = {
  en: ['This page could not be loaded.', 'Reload'],
  tr: ['Sayfa yüklenemedi.', 'Yeniden yükle'],
  de: ['Die Seite konnte nicht geladen werden.', 'Neu laden'],
};

class PageBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  declare props: { children: React.ReactNode };
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    const lang = document.documentElement.lang as keyof typeof texts;
    const [message, reload] = texts[lang] ?? texts.en;
    return (
      <div role="alert" style={{ minHeight: '100vh', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: '1.5rem', background: '#000', color: '#ece7dc' }}>
        <p>{message}</p>
        <button onClick={() => window.location.reload()} style={{ padding: '0.75rem 1.5rem', borderRadius: 999, background: '#f0c07c', color: '#14100a', fontWeight: 600 }}>{reload}</button>
      </div>
    );
  }
}

export default PageBoundary;
