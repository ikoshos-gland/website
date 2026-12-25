import React, { useEffect, useState } from 'react';
import './magnify-workflow.css';

const steps = [
  { title: 'Örnek hazırlığı', tag: 'PFA · 30–50 µm', color: '#c4b5fd', text: 'Önceden PFA ile sabitlenmiş beyin kesiti hazırlanır. İnce kesit, sonraki çözeltilerin dokuya ulaşmasını sağlar.', cue: 'Başlangıç: sabitlenmiş beyin kesiti' },
  { title: 'Soğuk infiltrasyon', tag: '4 °C · 30 dakika', color: '#67e8f9', text: 'Aktive edilmiş monomer karışımı soğukta kesite nüfuz eder. Bu bekleme, jelasyon öncesinde bileşenlerin dokuya yayılmasını sağlar.', cue: 'Monomerler kesitin içine yayılır' },
  { title: 'Jelasyon', tag: '37 °C → 60 °C', color: '#a5b4fc', text: 'Hidrojel ağı oluşur; metakrolein biyomoleküllerin jele bağlanmasına katılır. Hızlı program: 37 °C’de 2 saat, ardından 60 °C’de 1 saat. Alternatif: 37 °C’de gece boyunca.', cue: 'Doku boyunca bir polimer ağı oluşur' },
  { title: 'Homojenizasyon', tag: '80 °C · 8 saat', color: '#fdba74', text: 'Önceden ısıtılmış homojenizasyon tamponu, doku yapısını gevşeterek jel içinde daha eşit genişlemeye hazırlar.', cue: 'Jele bağlı örnek sıcak tamponla işlenir' },
  { title: 'SDS uzaklaştırma', tag: 'C12E10 ile yıkama', color: '#5eead4', text: 'Ardışık yıkamalarla SDS uzaklaştırılır. Oda sıcaklığındaki yıkamalar, 60 °C’deki inkübasyon ve son yıkamalar aşağıdaki protokolde ayrıntılıdır.', cue: 'Tampon değişimleriyle SDS uzaklaşır' },
  { title: 'Boyama', tag: 'Hedefe göre işaretleme', color: '#f0abfc', text: 'Deneyin amacına göre immünboyama, toplam protein veya lipid boyaması seçilir. Görseldeki renkli noktalar işaretlenmiş hedefleri temsil eder.', cue: 'Görüntülenecek hedefler görünür hale gelir' },
  { title: 'Suda genişletme', tag: 'Su değişimleri', color: '#7dd3fc', text: 'Jel su alarak büyür. Genişleme dengelenene kadar su değiştirilir; elde edilen büyüme örneğe ve koşullara bağlıdır.', cue: 'Hedefler arasındaki fiziksel mesafe artar' },
  { title: 'Görüntüleme ve ölçüm', tag: 'Önce / sonra karşılaştır', color: '#bef264', text: 'Genişlemiş örnek görüntülenir. Eşleşen yapıların önceki ve sonraki uzunluklarından doğrusal genişleme faktörü hesaplanır: EF = Lson / Lilk.', cue: 'Genişleme faktörü ölçülür; sabit kabul edilmez' },
];

export default function MagnifyWorkflow() {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { setReduced(query.matches); if (query.matches) setPlaying(false); };
    sync(); query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    if (!playing || reduced) return;
    const timer = window.setInterval(() => setActive(n => {
      if (n === steps.length - 1) { setPlaying(false); return n; }
      return n + 1;
    }), 6500);
    return () => window.clearInterval(timer);
  }, [playing, reduced]);
  const step = steps[active];
  const choose = (n: number) => { setActive(n); setPlaying(false); };
  const expanded = active >= 6;
  return <section className={`magnify-flow ${playing ? 'is-playing' : ''}`} style={{ '--mf-accent': step.color } as React.CSSProperties} aria-label="Magnify deney akışı">
    <div className="mf-top"><span>MAGNIFY / DENEY ATLASI</span><span>08 AŞAMA · PFA BEYİN KESİTİ</span></div>
    <div className="mf-layout">
      <div className="mf-scene">
        <svg viewBox="0 0 440 320" role="img" aria-label={step.cue}>
          <defs><radialGradient id="mf-glow"><stop stopColor={step.color} stopOpacity=".16"/><stop offset="1" stopColor={step.color} stopOpacity="0"/></radialGradient></defs>
          <ellipse cx="220" cy="160" rx="210" ry="150" fill="url(#mf-glow)"/>
          <path d="M55 240H385M75 250H365" stroke="#ffffff20" strokeWidth="2"/>
          <g className="mf-specimen" style={{ transform: `translate(220px, 156px) scale(${expanded ? 1.32 : .88})` }}>
            <rect x="-106" y="-68" width="212" height="136" rx="30" fill={step.color} fillOpacity={active >= 2 ? '.09' : '.03'} stroke={step.color} strokeOpacity=".6"/>
            <g opacity={active < 3 ? .8 : .25} stroke={step.color} fill="none" strokeWidth="2">
              <path d="M-80 25Q-55-60-20-15T40 0T85-35M-20-15L-38-48M40 0L60 42M-60-12L-84-35M10 0L-5 45"/>
              <path d="M-75 50Q-25 15 5 30T80 38M5 30L25 58"/>
            </g>
            {active >= 2 && <g className="mf-network" stroke={step.color} strokeWidth=".8" opacity=".55">
              {Array.from({length: 7}, (_, i) => <path key={`v${i}`} d={`M${-90+i*30} -55V55`}/>)}
              {Array.from({length: 5}, (_, i) => <path key={`h${i}`} d={`M-90 ${-55+i*27.5}H90`}/>)}
            </g>}
            {Array.from({length: 18}, (_, i) => <circle key={i} className={active >= 5 ? 'mf-marker' : ''} cx={-78 + (i*37)%156} cy={-45 + (i*23)%90} r={active >= 5 ? 3.4 : 2.4} fill={active >= 5 ? ['#f0abfc','#67e8f9','#bef264'][i%3] : step.color} opacity={active === 0 ? .35 : .9} style={{animationDelay:`${i*.13}s`}}/>)}
          </g>
          {(active === 1 || active === 4 || active === 6) && <g fill={step.color}>
            {Array.from({length: 12}, (_, i) => <circle key={i} className={`mf-particle ${active === 4 ? 'mf-out' : ''}`} cx={60 + i*28} cy={65+(i%3)*8} r="3" style={{animationDelay:`${i*.22}s`}}/>)}
          </g>}
          {active === 3 && <g className="mf-heat" fill="none" stroke={step.color} strokeWidth="2">{[150,220,290].map(x => <path key={x} d={`M${x} 245q-10-12 0-24t0-24`}/>)}</g>}
          {active === 7 && <g stroke={step.color} fill="none"><path className="mf-scan" d="M62 90H378" strokeWidth="2"/><path d="M80 265H360M80 260V270M360 260V270"/><text x="220" y="289" textAnchor="middle" fill={step.color} stroke="none" fontSize="12">Lson / Lilk = EF</text></g>}
          <text x="24" y="28" fill={step.color} fontSize="11" letterSpacing="2">{String(active+1).padStart(2,'0')} / 08</text>
        </svg>
        <span className="mf-cue">{step.cue}</span>
      </div>
      <div className="mf-detail" aria-live={playing ? 'off' : 'polite'}><span className="mf-tag">{step.tag}</span><h3>{step.title}</h3><p>{step.text}</p>
        <div className="mf-controls"><button type="button" disabled={active===0} onClick={() => choose(active-1)} aria-label="Önceki aşama">←</button><button type="button" disabled={reduced} onClick={() => { if (active===7) setActive(0); setPlaying(!playing); }}>{playing ? 'Duraklat' : 'Akışı oynat'}</button><button type="button" disabled={active===7} onClick={() => choose(active+1)} aria-label="Sonraki aşama">→</button></div>
      </div>
    </div>
    <div className="mf-steps">{steps.map((s,i) => <button type="button" key={s.title} onClick={() => choose(i)} aria-pressed={active===i}><span>{String(i+1).padStart(2,'0')}</span>{s.title}</button>)}</div>
    <div className="mf-note">Şematik gösterim; boyutlar ve hareket hızı ölçekli değildir. Süreler ve reaktif ayrıntıları aşağıdaki protokolde yer alır.{reduced && ' Azaltılmış hareket tercihi etkin; aşamaları düğmelerle seçebilirsiniz.'}</div>
  </section>;
}
