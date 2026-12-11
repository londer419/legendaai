import { useEffect, useRef, useState } from 'react';
import { pipeline, env } from '@huggingface/transformers';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import { Upload, Captions, Download, Play, Pause, FileVideo, Sparkles, LoaderCircle, CheckCircle2, AlertCircle, X, Type, Languages, Cpu, RotateCcw } from 'lucide-react';

env.allowLocalModels = false;
env.useBrowserCache = true;

const MODEL = 'onnx-community/whisper-tiny';
const formatTime = (seconds) => {
  const s = Math.max(0, Number(seconds) || 0);
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')},${String(Math.floor((s % 1) * 1000)).padStart(3, '0')}`;
};
const makeSrt = (items) => items.map((item, i) => `${i + 1}\n${formatTime(item.start)} --> ${formatTime(item.end)}\n${item.text.trim()}\n`).join('\n');

export default function App() {
  const [file, setFile] = useState(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [segments, setSegments] = useState([]);
  const [status, setStatus] = useState('idle');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [fontSize, setFontSize] = useState(24);
  const [subtitleColor, setSubtitleColor] = useState('#ffffff');
  const [language, setLanguage] = useState('portuguese');
  const [modelReady, setModelReady] = useState(false);
  const [activeSegment, setActiveSegment] = useState(0);
  const [exporting, setExporting] = useState(false);
  const videoRef = useRef(null);
  const ffmpegRef = useRef(null);
  const transcriberRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => () => { if (videoUrl) URL.revokeObjectURL(videoUrl); }, [videoUrl]);

  const chooseFile = (selected) => {
    if (!selected) return;
    if (!selected.type.startsWith('video/') && !selected.type.startsWith('audio/')) {
      setError('Escolha um arquivo de vídeo ou áudio.');
      return;
    }
    if (selected.size > 150 * 1024 * 1024) {
      setError('O arquivo precisa ter até 150 MB para evitar falta de memória no navegador.');
      return;
    }
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setFile(selected);
    setVideoUrl(URL.createObjectURL(selected));
    setSegments([]);
    setError('');
    setStatus('idle');
    setProgress(0);
  };

  const loadFFmpeg = async () => {
    if (ffmpegRef.current?.loaded) return ffmpegRef.current;
    const ffmpeg = new FFmpeg();
    ffmpeg.on('progress', ({ progress: p }) => setProgress(Math.min(25, Math.round(p * 25))));
    const base = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm';
    await ffmpeg.load({
      coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm')
    });
    ffmpegRef.current = ffmpeg;
    return ffmpeg;
  };

  const loadModel = async () => {
    if (transcriberRef.current) return transcriberRef.current;
    setMessage('Baixando o modelo gratuito de reconhecimento de voz…');
    const asr = await pipeline('automatic-speech-recognition', MODEL, {
      device: 'wasm',
      dtype: 'q8',
      progress_callback: (info) => {
        if (info.status === 'progress' && info.total) {
          const p = Math.round((info.loaded / info.total) * 100);
          setMessage(`Baixando modelo de IA: ${p}%`);
        } else if (info.status === 'downloading') {
          setMessage('Baixando modelo de IA…');
        }
      }
    });
    transcriberRef.current = asr;
    setModelReady(true);
    return asr;
  };

  const transcribe = async () => {
    if (!file || status === 'working') return;
    setError('');
    setStatus('working');
    setProgress(0);
    let stage = 'preparação do vídeo';
    try {
      setMessage('Preparando o vídeo no seu aparelho…');
      stage = 'carregamento do conversor de áudio';
      const ffmpeg = await loadFFmpeg();
      const inputName = `input-${Date.now()}`;
      const outputName = 'audio-16k.wav';
      await ffmpeg.writeFile(inputName, new Uint8Array(await file.arrayBuffer()));
      setMessage('Extraindo o áudio do vídeo…');
      stage = 'extração do áudio';
      const exitCode = await ffmpeg.exec(['-i', inputName, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-f', 'wav', outputName]);
      if (exitCode !== 0) throw new Error('O FFmpeg não conseguiu extrair o áudio. Confirme se o MP4 tem faixa de áudio.');
      const audioBytes = await ffmpeg.readFile(outputName);
      stage = 'leitura do áudio extraído';
      const audioContext = new AudioContext({ sampleRate: 16000 });
      const audioBuffer = await audioContext.decodeAudioData(audioBytes.buffer.slice(audioBytes.byteOffset, audioBytes.byteOffset + audioBytes.byteLength));
      const audio = audioBuffer.getChannelData(0);
      await audioContext.close();
      setProgress(28);
      stage = 'carregamento do modelo de inteligência artificial';
      const asr = await loadModel();
      setMessage('A IA está reconhecendo a fala…');
      stage = 'reconhecimento da fala';
      const result = await asr(audio, {
        ...(language !== 'auto' ? { language } : {}),
        task: 'transcribe',
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: true
      });
      const chunks = result.chunks || [];
      const parsed = chunks.map((chunk) => {
        const start = Number(chunk.timestamp?.[0] ?? 0);
        const end = Number.isFinite(Number(chunk.timestamp?.[1])) ? Number(chunk.timestamp[1]) : start + 2;
        return { start, end, text: chunk.text || '' };
      }).filter((item) => item.text.trim());
      if (!parsed.length && result.text) {
        parsed.push({ start: 0, end: audioBuffer.duration || 3, text: result.text });
      }
      setSegments(parsed);
      setProgress(100);
      setMessage('Legendas criadas! Revise o texto antes de exportar.');
      setStatus('done');
      await ffmpeg.deleteFile(inputName).catch(() => {});
      await ffmpeg.deleteFile(outputName).catch(() => {});
    } catch (err) {
      console.error(err);
      const detail = err instanceof Error ? err.message : String(err || 'erro desconhecido');
      setError(detail.toLowerCase().includes('memory') || detail.toLowerCase().includes('out of memory') ? 'Seu aparelho ficou sem memória. Tente fechar outros aplicativos e usar um vídeo menor.' : `Falha na etapa: ${stage}. Detalhe: ${detail}.`);
      setStatus('error');
      setMessage('');
    }
  };

  const updateSegment = (index, field, value) => setSegments((old) => old.map((item, i) => i === index ? { ...item, [field]: value } : item));
  const download = (type) => {
    const content = type === 'srt' ? makeSrt(segments) : 'WEBVTT\n\n' + segments.map((item) => `${formatTime(item.start).replace(',', '.')} --> ${formatTime(item.end).replace(',', '.')}\n${item.text.trim()}\n`).join('\n');
    const blob = new Blob([content], { type: type === 'srt' ? 'text/plain;charset=utf-8' : 'text/vtt;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `legendas.${type}`;
    a.click();
    URL.revokeObjectURL(url);
  };


  const exportMp4 = async () => {
    if (!file || !segments.length || exporting) return;
    const sourceVideo = videoRef.current;
    if (!sourceVideo) { setError('Carregue um vídeo para exportar em MP4.'); return; }
    setExporting(true);
    setError('');
    setProgress(0);
    setMessage('Preparando o vídeo vertical e as legendas…');
    let ffmpeg;
    const createdFiles = [];
    try {
      if (!Number.isFinite(sourceVideo.duration) || !sourceVideo.videoWidth) {
        await new Promise((resolve, reject) => {
          sourceVideo.addEventListener('loadedmetadata', resolve, { once: true });
          sourceVideo.addEventListener('error', () => reject(new Error('Não foi possível ler os dados do vídeo.')), { once: true });
          sourceVideo.load();
        });
      }
      const duration = sourceVideo.duration;
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('Duração do vídeo inválida.');
      ffmpeg = await loadFFmpeg();
      const inputName = 'export-source-video';
      const outputName = 'legendaai-vertical.mp4';
      await ffmpeg.writeFile(inputName, new Uint8Array(await file.arrayBuffer()));
      createdFiles.push(inputName);
      const canvas = document.createElement('canvas');
      canvas.width = 1080; canvas.height = 230;
      const ctx = canvas.getContext('2d');
      const inputArgs = ['-i', inputName];
      const filters = ['[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1[base]'];
      let previous = 'base';
      for (let i = 0; i < segments.length; i++) {
        const segment = segments[i];
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const px = Math.max(36, Math.min(72, Number(fontSize) * 2));
        ctx.font = '700 ' + px + 'px Arial, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const words = String(segment.text || '').trim().split(/\s+/).filter(Boolean);
        const lines = []; let line = '';
        for (const word of words) {
          const candidate = line ? line + ' ' + word : word;
          if (line && ctx.measureText(candidate).width > 960) { lines.push(line); line = word; }
          else line = candidate;
        }
        if (line) lines.push(line);
        const visible = lines.slice(0, 2);
        const lineHeight = px * 1.15;
        const firstY = canvas.height / 2 - ((visible.length - 1) * lineHeight) / 2;
        ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(6, px * 0.13);
        ctx.strokeStyle = 'rgba(0,0,0,0.94)'; ctx.fillStyle = subtitleColor;
        visible.forEach((txt, j) => {
          const y = firstY + j * lineHeight;
          ctx.strokeText(txt, 540, y, 960); ctx.fillText(txt, 540, y, 960);
        });
        const png = await new Promise((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error('Falha ao preparar legenda.')), 'image/png'));
        const caption = 'caption-' + i + '.png';
        await ffmpeg.writeFile(caption, new Uint8Array(await png.arrayBuffer()));
        createdFiles.push(caption);
        inputArgs.push('-loop', '1', '-framerate', '30', '-i', caption);
        const next = i === segments.length - 1 ? 'vout' : 'v' + i;
        const start = Math.max(0, Number(segment.start) || 0);
        const end = Math.min(duration, Math.max(start + 0.05, Number(segment.end) || start + 2));
        filters.push('[' + previous + '][' + (i + 1) + ':v]overlay=(W-w)/2:H-h-150:enable=between(t\\,' + start + '\\,' + end + ')[' + next + ']');
        previous = next;
      }
      setMessage('Renderizando MP4 vertical com legendas embutidas…');
      const args = [...inputArgs, '-filter_complex', filters.join(';'), '-map', '[vout]', '-map', '0:a?',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k', '-t', String(duration), '-movflags', '+faststart', '-y', outputName];
      const exitCode = await ffmpeg.exec(args);
      if (exitCode !== 0) throw new Error('O FFmpeg não conseguiu gerar o MP4. Tente novamente com um vídeo menor.');
      const output = await ffmpeg.readFile(outputName);
      const url = URL.createObjectURL(new Blob([output], { type: 'video/mp4' }));
      const a = document.createElement('a'); a.href = url; a.download = 'legendaai-vertical.mp4'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setProgress(100); setMessage('MP4 vertical exportado com as legendas gravadas no vídeo!');
    } catch (err) {
      console.error(err);
      setError('Não foi possível exportar o MP4. ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      if (ffmpeg) for (const name of [...createdFiles, 'legendaai-vertical.mp4']) await ffmpeg.deleteFile(name).catch(() => {});
      setExporting(false);
    }
  };

  const jumpTo = (time, index) => {
    if (videoRef.current) {
      videoRef.current.currentTime = time;
      videoRef.current.play();
      setPlaying(true);
      setActiveSegment(index);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-mark"><Captions size={23} /></span><span>Legenda<span className="brand-accent">AI</span></span></a>
        <div className="free-pill"><span /> 100% GRÁTIS</div>
      </header>
      <main className="main-content">
        <section className="hero">
          <div className="eyebrow"><Sparkles size={14} /> LEGENDAS COM INTELIGÊNCIA ARTIFICIAL</div>
          <h1>Seu vídeo. Suas palavras.<br /><span>Legendas em minutos.</span></h1>
          <p>Gere legendas automaticamente sem pagar por minuto, sem cadastro e sem enviar seus arquivos para um servidor.</p>
          <div className="feature-row"><span><Cpu size={15} /> IA no seu aparelho</span><span><CheckCircle2 size={15} /> Sem API paga</span><span><Languages size={15} /> Português e mais idiomas</span></div>
        </section>

        <section className="workspace">
          <div className="panel upload-panel">
            <div className="panel-heading"><div><span className="step">01</span><h2>Enviar arquivo</h2></div><span className="subtle">MP4, MOV, WEBM, MP3</span></div>
            {!file ? (
              <button className="dropzone" onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); chooseFile(e.dataTransfer.files?.[0]); }}>
                <span className="upload-icon"><Upload size={26} /></span><strong>Arraste seu vídeo até aqui</strong><span>ou clique para escolher um arquivo</span><small>Tamanho máximo: 150 MB</small>
              </button>
            ) : (
              <div className="file-card"><span className="file-icon"><FileVideo size={24} /></span><div className="file-info"><strong>{file.name}</strong><span>{(file.size / 1024 / 1024).toFixed(1)} MB</span></div><button className="icon-button" aria-label="Remover arquivo" onClick={() => { setFile(null); setVideoUrl(''); setSegments([]); setStatus('idle'); }}><X size={18} /></button></div>
            )}
            <input ref={fileRef} type="file" accept="video/*,audio/*" hidden onChange={(e) => chooseFile(e.target.files?.[0])} />
            <div className="settings-grid">
              <label><span><Languages size={15} /> Idioma falado</span><select value={language} onChange={(e) => setLanguage(e.target.value)}><option value="portuguese">Português</option><option value="english">Inglês</option><option value="spanish">Espanhol</option><option value="french">Francês</option><option value="german">Alemão</option><option value="italian">Italiano</option><option value="japanese">Japonês</option><option value="auto">Detectar automaticamente</option></select></label>
              <label><span><Type size={15} /> Tamanho da legenda</span><select value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))}><option value="18">Pequeno</option><option value="24">Médio</option><option value="30">Grande</option><option value="36">Extra grande</option></select></label>
            </div>
            <button className="primary-button" disabled={!file || status === 'working'} onClick={transcribe}>{status === 'working' ? <><LoaderCircle className="spin" size={18} /> Processando…</> : <><Sparkles size={18} /> Gerar legendas grátis</>}</button>
            {status === 'working' && <div className="progress-area"><div className="progress-copy"><span>{message}</span><b>{progress}%</b></div><div className="progress-track"><div style={{ width: `${progress}%` }} /></div><small>O processamento acontece no seu aparelho. Não feche esta página.</small></div>}
            {status === 'done' && <div className="success-note"><CheckCircle2 size={17} /> {message}</div>}
            {error && <div className="error-note"><AlertCircle size={17} /> {error}</div>}
          </div>

          <div className="panel preview-panel">
            <div className="panel-heading"><div><span className="step">02</span><h2>Pré-visualização</h2></div>{file && <span className="subtle">PRÉVIA</span>}</div>
            {videoUrl ? <div className="video-wrap vertical-preview"><video ref={videoRef} src={videoUrl} controls onTimeUpdate={(e) => { setCurrentTime(e.target.currentTime); const idx = segments.findIndex((s) => e.target.currentTime >= s.start && e.target.currentTime <= s.end); if (idx >= 0) setActiveSegment(idx); }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} /><div className="video-caption" style={{ fontSize: `${fontSize}px`, color: subtitleColor }}>{segments.find((s) => currentTime >= s.start && currentTime <= s.end)?.text || ''}</div></div> : <div className="preview-empty"><span><Play size={28} /></span><strong>Seu vídeo aparecerá aqui</strong><small>Envie um arquivo para começar</small></div>}
            <div className="preview-options"><label>Cor do texto <input type="color" value={subtitleColor} onChange={(e) => setSubtitleColor(e.target.value)} /></label><span className="preview-hint">A prévia mostra a legenda sincronizada.</span></div>
          </div>
        </section>

        <section className="panel results-panel">
          <div className="panel-heading"><div><span className="step">03</span><h2>Editar e exportar</h2></div>{segments.length > 0 && <span className="count-pill">{segments.length} trechos</span>}</div>
          {segments.length ? <>
            <div className="results-toolbar"><span>Toque em um trecho para ir até esse momento do vídeo. Você pode editar o texto.</span><div><button className="secondary-button mp4-button" disabled={exporting} onClick={exportMp4}><Download size={16} /> {exporting ? 'Gerando MP4…' : 'Exportar MP4 9:16'}</button><button className="secondary-button" onClick={() => download('srt')}><Download size={16} /> Baixar SRT</button><button className="secondary-button" onClick={() => download('vtt')}><Download size={16} /> Baixar VTT</button></div></div>
            {exporting && <div className="progress-area export-progress"><div className="progress-copy"><span>{message}</span><b>Processando</b></div><div className="progress-track"><div style={{ width: '65%' }} /></div><small>A exportação é feita no seu aparelho. Mantenha esta página aberta.</small></div>}
            <div className="segments-list">{segments.map((item, i) => <div className={`segment-row ${activeSegment === i ? 'active' : ''}`} key={i}><button className="timestamp" onClick={() => jumpTo(item.start, i)}>{formatTime(item.start).slice(3, 8)} <Play size={12} /></button><textarea value={item.text} rows={Math.max(1, Math.ceil(item.text.length / 75))} onChange={(e) => updateSegment(i, 'text', e.target.value)} aria-label={`Legenda ${i + 1}`} /><button className="remove-segment" title="Excluir trecho" onClick={() => setSegments((old) => old.filter((_, j) => j !== i))}><X size={16} /></button></div>)}</div>
          </> : <div className="results-empty"><Captions size={25} /><span>Suas legendas aparecerão aqui depois da transcrição.</span></div>}
        </section>
        <div className="privacy-note"><Cpu size={16} /><span><strong>Privacidade:</strong> o vídeo e o áudio são processados localmente no navegador. O modelo de IA é baixado de um repositório público na primeira utilização e fica em cache quando o navegador permite.</span></div>
        <footer>LegendaAI <span>•</span> Feito para criar sem gastar.</footer>
      </main>
    </div>
  );
}