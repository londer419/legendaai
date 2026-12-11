import { useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';

const VideoSaver = registerPlugin('VideoSaver');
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
  const ffmpegOperationRef = useRef('transcribe');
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
    ffmpeg.on('progress', ({ progress: p }) => {
      const ratio = Math.max(0, Math.min(1, Number(p) || 0));
      if (ffmpegOperationRef.current === 'export') {
        setProgress(5 + Math.round(ratio * 90));
      } else {
        setProgress(Math.round(ratio * 25));
      }
    });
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
    ffmpegOperationRef.current = 'transcribe';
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
  const exportMp4 = async () => {
    if (!file || !segments.length || exporting) return;
    const sourceVideo = videoRef.current;
    if (!sourceVideo) { setError('Carregue um vídeo para exportar em MP4.'); return; }
    ffmpegOperationRef.current = 'export';
    setExporting(true);
    setError('');
    setProgress(0);
    setMessage('Preparando as legendas para exportação…');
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
      const subtitleName = 'captions.ass';
      const outputName = 'legendaai-vertical.mp4';
      await ffmpeg.writeFile(inputName, new Uint8Array(await file.arrayBuffer()));
      createdFiles.push(inputName);

      const assTime = (seconds) => {
        const total = Math.max(0, Number(seconds) || 0);
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        const secs = Math.floor(total % 60);
        const centiseconds = Math.floor((total % 1) * 100);
        return hours + ':' + String(minutes).padStart(2, '0') + ':' + String(secs).padStart(2, '0') + '.' + String(centiseconds).padStart(2, '0');
      };
      const assColor = (hex) => {
        const match = /^#?([0-9a-f]{6})$/i.exec(hex || '');
        const value = match ? match[1] : 'ffffff';
        return '&H00' + value.slice(4, 6) + value.slice(2, 4) + value.slice(0, 2).toUpperCase();
      };
      const escapeAss = (value) => String(value || '')
        .replace(/\\/g, '\\\\')
        .replace(/\{/g, '\\{')
        .replace(/\}/g, '\\}')
        .replace(/\r?\n/g, '\\N');
      const assFontSize = Math.max(36, Math.min(72, (Number(fontSize) || 24) * 2));
      const dialogue = segments.flatMap((segment) => {
        const startTime = Math.max(0, Number(segment.start) || 0);
        const endTime = Math.min(duration, Math.max(startTime + 0.05, Number(segment.end) || startTime + 2));
        if (startTime >= duration || endTime <= startTime) return [];
        const words = String(segment.text || '').trim().split(/\s+/).filter(Boolean);
        if (!words.length) return [];
        const segmentDuration = endTime - startTime;
        return words.map((word, index) => {
          const wordStart = startTime + (segmentDuration * index / words.length);
          const wordEnd = index === words.length - 1
            ? endTime
            : startTime + (segmentDuration * (index + 1) / words.length);
          if (wordEnd <= wordStart) return '';
          const wordDuration = wordEnd - wordStart;
          const wordDurationMs = Math.max(1, Math.round(wordDuration * 1000));
          const fadeInMs = Math.min(220, Math.max(90, Math.floor(wordDurationMs * 0.32)));
          const fadeOutMs = Math.min(200, Math.max(90, Math.floor(wordDurationMs * 0.30)));
          const fadeOutStart = Math.max(fadeInMs, wordDurationMs - fadeOutMs);
          const animation = '{\\fad(' + fadeInMs + ',' + fadeOutMs + ')\\fscx65\\fscy65\\blur2\\t(0,' + fadeInMs + ',\\fscx112\\fscy112\\blur0)\\t(' + fadeInMs + ',' + (fadeInMs + 90) + ',\\fscx100\\fscy100)\\t(' + fadeOutStart + ',' + wordDurationMs + ',\\fscx82\\fscy82\\blur2)\\move(540,1800,540,1752,0,' + fadeInMs + ')}';
          return 'Dialogue: 0,' + assTime(wordStart) + ',' + assTime(wordEnd) + ',Default,,0,0,0,,' + animation + escapeAss(word);
        }).filter(Boolean);
      }).flat().join('\n');
      if (!dialogue.trim()) throw new Error('Não há texto de legenda válido para incorporar ao vídeo.');
      const ass = '[Script Info]\n' +
        'Title: LegendaAI\nScriptType: v4.00+\nWrapStyle: 2\nScaledBorderAndShadow: yes\nPlayResX: 1080\nPlayResY: 1920\n\n' +
        '[V4+ Styles]\n' +
        'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n' +
        'Style: Default,Arial,' + assFontSize + ',' + assColor(subtitleColor) + ',&H000000FF,&H0F000000,&H00000000,-1,0,0,0,100,100,0,0,1,6,0,2,60,60,150,1\n\n' +
        '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n' + dialogue + '\n';
      await ffmpeg.writeFile(subtitleName, new TextEncoder().encode(ass));
      createdFiles.push(subtitleName);

      setProgress(5);
      setMessage('Renderizando MP4 com legendas incorporadas…');
      const videoFilter = 'scale=1080:1920:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=1080:1920,setsar=1,ass=filename=/captions.ass:original_size=1080x1920';
      const args = [
        '-i', inputName, '-vf', videoFilter, '-map', '0:v:0', '-map', '0:a?',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'fastdecode', '-crf', '23', '-pix_fmt', 'yuv420p',
        '-fps_mode', 'cfr', '-c:a', 'aac', '-b:a', '128k', '-t', String(duration), '-movflags', '+faststart',
        '-y', outputName
      ];
      const exitCode = await ffmpeg.exec(args);
      if (exitCode !== 0) throw new Error('O FFmpeg não conseguiu gerar o MP4. Tente novamente com um vídeo menor.');
      setProgress(98);
      setMessage('Finalizando o arquivo MP4…');
      const output = await ffmpeg.readFile(outputName);
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
        const outputBytes = output instanceof Uint8Array ? output : new TextEncoder().encode(output);
        const chunkSize = 256 * 1024;
        let saveStarted = false;
        try {
          setMessage('Salvando vídeo em Filmes/LegendaAI…');
          await VideoSaver.startSave();
          saveStarted = true;
          for (let offset = 0; offset < outputBytes.length; offset += chunkSize) {
            const chunk = outputBytes.subarray(offset, Math.min(offset + chunkSize, outputBytes.length));
            let binary = '';
            for (let i = 0; i < chunk.length; i += 0x8000) {
              binary += String.fromCharCode(...chunk.subarray(i, Math.min(i + 0x8000, chunk.length)));
            }
            await VideoSaver.appendChunk({ data: btoa(binary) });
            setProgress(98 + Math.floor((Math.min(offset + chunk.length, outputBytes.length) / outputBytes.length) * 2));
          }
          await VideoSaver.finishSave();
          saveStarted = false;
          setProgress(100);
          setMessage('Vídeo salvo em Filmes/LegendaAI. Abra a Galeria ou o gerenciador de arquivos.');
        } catch (saveError) {
          if (saveStarted) await VideoSaver.cancelSave().catch(() => {});
          throw saveError;
        }
      } else {
        const url = URL.createObjectURL(new Blob([output], { type: 'video/mp4' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'legendaai-vertical.mp4';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setProgress(100);
        setMessage('MP4 vertical exportado com as legendas gravadas no vídeo!');
      }
    } catch (err) {
      console.error(err);
      const detail = err instanceof Error ? err.message : String(err);
      setError('Não foi possível exportar o MP4. ' + detail);
    } finally {
      if (ffmpeg) for (const name of [...createdFiles, 'legendaai-vertical.mp4']) await ffmpeg.deleteFile(name).catch(() => {});
      ffmpegOperationRef.current = 'transcribe';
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

  const activeCaptionIndex = segments.findIndex((segment) => currentTime >= segment.start && currentTime <= segment.end);
  const activeCaptionSegment = activeCaptionIndex >= 0 ? segments[activeCaptionIndex] : null;
  const activeCaptionWords = activeCaptionSegment?.text?.trim().split(/\s+/).filter(Boolean) || [];
  const activeCaptionDuration = activeCaptionSegment
    ? Math.max(0.05, activeCaptionSegment.end - activeCaptionSegment.start)
    : 0;
  const activeWordIndex = activeCaptionWords.length
    ? Math.min(activeCaptionWords.length - 1, Math.floor(((currentTime - activeCaptionSegment.start) / activeCaptionDuration) * activeCaptionWords.length))
    : -1;
  const activeCaptionWord = activeWordIndex >= 0 ? activeCaptionWords[activeWordIndex] : '';
  const activeWordStart = activeCaptionSegment && activeWordIndex >= 0
    ? activeCaptionSegment.start + (activeCaptionDuration * activeWordIndex / activeCaptionWords.length)
    : 0;
  const activeWordEnd = activeCaptionSegment && activeWordIndex >= 0
    ? (activeWordIndex === activeCaptionWords.length - 1
      ? activeCaptionSegment.end
      : activeCaptionSegment.start + (activeCaptionDuration * (activeWordIndex + 1) / activeCaptionWords.length))
    : activeWordStart;
  const activeWordDuration = Math.max(0.05, activeWordEnd - activeWordStart);
  const activeWordElapsed = Math.max(0, currentTime - activeWordStart);
  const activeWordProgress = Math.min(1, activeWordElapsed / activeWordDuration);
  const isCaptionExiting = activeWordProgress >= 0.78;
  const activeCaptionKey = activeCaptionIndex + '-' + activeWordIndex;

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
              <label className="font-size-control"><span><Type size={15} /> Tamanho da legenda <strong>{fontSize}px</strong></span><input type="range" min="12" max="30" step="1" value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} /></label>
            </div>
            <button className="primary-button" disabled={!file || status === 'working'} onClick={transcribe}>{status === 'working' ? <><LoaderCircle className="spin" size={18} /> Processando…</> : <><Sparkles size={18} /> Gerar legendas grátis</>}</button>
            {status === 'working' && <div className="progress-area"><div className="progress-copy"><span>{message}</span><b>{progress}%</b></div><div className="progress-track"><div style={{ width: `${progress}%` }} /></div><small>O processamento acontece no seu aparelho. Não feche esta página.</small></div>}
            {status === 'done' && <div className="success-note"><CheckCircle2 size={17} /> {message}</div>}
            {error && <div className="error-note"><AlertCircle size={17} /> {error}</div>}
          </div>

          <div className="panel preview-panel">
            <div className="panel-heading"><div><span className="step">02</span><h2>Pré-visualização</h2></div>{file && <span className="subtle">PRÉVIA</span>}</div>
            {videoUrl ? <div className="video-wrap vertical-preview"><video ref={videoRef} src={videoUrl} controls onTimeUpdate={(e) => { setCurrentTime(e.target.currentTime); const idx = segments.findIndex((s) => e.target.currentTime >= s.start && e.target.currentTime <= s.end); if (idx >= 0) setActiveSegment(idx); }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />{activeCaptionWord && <div key={activeCaptionKey} className={`video-caption animated-caption ${isCaptionExiting ? 'caption-exiting' : ''}`} style={{ fontSize: `${fontSize}px`, color: subtitleColor }}>{activeCaptionWord}</div>}</div> : <div className="preview-empty"><span><Play size={28} /></span><strong>Seu vídeo aparecerá aqui</strong><small>Envie um arquivo para começar</small></div>}
            <div className="preview-options"><label>Cor do texto <input type="color" value={subtitleColor} onChange={(e) => setSubtitleColor(e.target.value)} /></label><span className="preview-hint">A prévia mostra a legenda sincronizada.</span></div>
          </div>
        </section>

        <section className="panel results-panel">
          <div className="panel-heading"><div><span className="step">03</span><h2>Editar e exportar</h2></div>{segments.length > 0 && <span className="count-pill">{segments.length} trechos</span>}</div>
          {segments.length ? <>
            <div className="results-toolbar"><span>Toque em um trecho para ir até esse momento do vídeo. Você pode editar o texto.</span><div><button className="secondary-button mp4-button" disabled={exporting} onClick={exportMp4}><Download size={16} /> {exporting ? 'Gerando vídeo com legendas…' : 'Exportar vídeo com legenda'}</button></div></div>
            {exporting && <div className="progress-area export-progress"><div className="progress-copy"><span>{message}</span><b>Processando</b></div><div className="progress-track"><div style={{ width: `${progress}%` }} /></div><small>A exportação é feita no seu aparelho. Mantenha esta página aberta.</small></div>}
            <div className="segments-list">{segments.map((item, i) => <div className={`segment-row ${activeSegment === i ? 'active' : ''}`} key={i}><button className="timestamp" onClick={() => jumpTo(item.start, i)}>{formatTime(item.start).slice(3, 8)} <Play size={12} /></button><textarea value={item.text} rows={Math.max(1, Math.ceil(item.text.length / 75))} onChange={(e) => updateSegment(i, 'text', e.target.value)} aria-label={`Legenda ${i + 1}`} /><button className="remove-segment" title="Excluir trecho" onClick={() => setSegments((old) => old.filter((_, j) => j !== i))}><X size={16} /></button></div>)}</div>
          </> : <div className="results-empty"><Captions size={25} /><span>Suas legendas aparecerão aqui depois da transcrição.</span></div>}
        </section>
        <div className="privacy-note"><Cpu size={16} /><span><strong>Privacidade:</strong> o vídeo e o áudio são processados localmente no navegador. O modelo de IA é baixado de um repositório público na primeira utilização e fica em cache quando o navegador permite.</span></div>
        <footer>LegendaAI <span>•</span> Feito para criar sem gastar.</footer>
      </main>
    </div>
  );
}