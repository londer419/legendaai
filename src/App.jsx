import { useEffect, useMemo, useRef, useState } from 'react';

const formatTime = (seconds) => {
  const ms = Math.max(0, Math.floor(seconds * 1000));
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  const milli = String(ms % 1000).padStart(3, '0');
  return `${h}:${m}:${s},${milli}`;
};
const toSrt = (segments) => segments.map((s, i) =>
  `${i + 1}\n${formatTime(s.start)} --> ${formatTime(s.end)}\n${s.text}\n`
).join('\n');

export default function App() {
  const [file, setFile] = useState(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [segments, setSegments] = useState([]);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [fontSize, setFontSize] = useState(22);
  const [color, setColor] = useState('#ffffff');
  const [position, setPosition] = useState('bottom');
  const [bold, setBold] = useState(true);
  const inputRef = useRef(null);
  const videoRef = useRef(null);
  useEffect(() => () => { if (videoUrl) URL.revokeObjectURL(videoUrl); }, [videoUrl]);
  const activeCaption = useMemo(() => segments.find(s => currentTime >= s.start && currentTime <= s.end)?.text || '', [segments, currentTime]);

  function chooseFile(selected) {
    if (!selected) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setFile(selected); setVideoUrl(URL.createObjectURL(selected));
    setSegments([]); setError(''); setStatus('idle');
  }
  async function generate() {
    if (!file) return;
    setStatus('working'); setError(''); setSegments([]);
    try {
      const data = new FormData(); data.append('video', file);
      const response = await fetch('/api/transcribe', { method: 'POST', body: data });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Falha na transcrição.');
      if (!result.segments?.length) throw new Error('Não encontrei fala no vídeo.');
      setSegments(result.segments); setStatus('done');
    } catch (e) { setError(e.message || 'Não foi possível conectar ao servidor.'); setStatus('error'); }
  }
  function downloadSrt() {
    const blob = new Blob([toSrt(segments)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `${file?.name.replace(/\.[^.]+$/, '') || 'legendas'}.srt`; a.click(); URL.revokeObjectURL(url);
  }
  return <main className="shell">
    <header className="topbar"><a className="brand" href="#"><span className="brand-icon">L</span> legenda<span>AI</span></a><span className="top-note"><i /> Legendas com inteligência artificial</span></header>
    <section className="hero"><div className="eyebrow"><span className="spark">✦</span> CRIADOR DE LEGENDAS AUTOMÁTICAS</div><h1>Seu vídeo. Suas palavras.<br /><em>Legendas em segundos.</em></h1><p>Envie seu vídeo e deixe a inteligência artificial transcrever e sincronizar as legendas para você.</p></section>
    <section className="workspace">
      <div className="panel upload-panel">
        <div className="section-head"><div><span className="step">01</span><h2>Seu vídeo</h2></div><span className="muted">MP4, MOV, WEBM</span></div>
        {!file ? <button className="dropzone" onClick={() => inputRef.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => {e.preventDefault();chooseFile(e.dataTransfer.files[0]);}}><span className="upload-icon">↑</span><strong>Arraste seu vídeo até aqui</strong><span>ou <u>escolha um arquivo</u> no dispositivo</span><small>Tamanho máximo: 500 MB</small></button> : <div className="file-card"><div className="file-icon">▶</div><div className="file-info"><strong>{file.name}</strong><span>{(file.size / 1024 / 1024).toFixed(1)} MB</span></div><button className="text-button" onClick={() => {setFile(null);setVideoUrl('');setSegments([]);}}>Remover</button></div>}
        <input ref={inputRef} type="file" accept="video/mp4,video/quicktime,video/webm,video/x-matroska" hidden onChange={e => chooseFile(e.target.files[0])} />
        {file && <div className="video-wrap"><video ref={videoRef} src={videoUrl} controls onTimeUpdate={e => setCurrentTime(e.target.currentTime)} /><div className={`caption-preview ${position}`} style={{fontSize,color,fontWeight:bold?800:500}}>{activeCaption || (segments.length ? ' ' : 'A legenda aparecerá aqui')}</div></div>}
        <button className="primary-button" disabled={!file || status==='working'} onClick={generate}>{status==='working'?<><span className="spinner"/> Gerando suas legendas...</>:<><span>✦</span> Gerar legendas automáticas</>}</button>
        {status==='working' && <p className="helper center">Estamos extraindo o áudio e reconhecendo a fala. Isso pode levar alguns instantes.</p>}
        {error && <div className="error">{error}</div>}
      </div>
      <div className="panel settings-panel">
        <div className="section-head"><div><span className="step">02</span><h2>Estilo da legenda</h2></div><span className="muted">Pré-visualização</span></div>
        <div className="setting"><div className="setting-label"><label>Tamanho do texto</label><b>{fontSize}px</b></div><input type="range" min="14" max="36" value={fontSize} onChange={e=>setFontSize(Number(e.target.value))}/></div>
        <div className="setting"><label>Cor do texto</label><div className="colors">{['#ffffff','#ffe16b','#9be7ff','#ff9bd2','#b9ffa8'].map(c=><button key={c} aria-label={c} className={color===c?'color active':'color'} style={{background:c}} onClick={()=>setColor(c)}/>)}</div></div>
        <div className="setting"><label>Posição na tela</label><div className="segmented">{[['top','Topo'],['center','Centro'],['bottom','Embaixo']].map(([v,t])=><button key={v} className={position===v?'selected':''} onClick={()=>setPosition(v)}>{t}</button>)}</div></div>
        <div className="setting toggle-row"><div><label>Texto em negrito</label><span className="helper">Destaque as palavras na tela</span></div><button className={bold?'toggle on':'toggle'} onClick={()=>setBold(!bold)} aria-label="Alternar negrito"><span/></button></div>
        <div className="tip"><span>✦</span><p>As alterações de estilo aparecem na prévia. Baixe o arquivo SRT para usar as legendas no seu editor de vídeo.</p></div>
        <button className="download-button" disabled={!segments.length} onClick={downloadSrt}>↓ &nbsp; Baixar legendas (.SRT)</button>
        {segments.length>0 && <p className="success">✓ {segments.length} trechos de legenda gerados com sucesso.</p>}
      </div>
    </section>
    {segments.length>0 && <section className="panel transcript"><div className="section-head"><div><span className="step">03</span><h2>Legendas geradas</h2></div><span className="muted">{segments.length} trechos</span></div><div className="caption-list">{segments.map((s,i)=><button className="caption-row" key={i} onClick={()=>{if(videoRef.current)videoRef.current.currentTime=s.start;}}><span>{formatTime(s.start).slice(3,8)}</span><p>{s.text}</p><small>↗</small></button>)}</div></section>}
    <footer><span className="brand small"><span className="brand-icon">L</span> legenda<span>AI</span></span><span>Feito para dar voz às suas ideias.</span></footer>
  </main>;
}