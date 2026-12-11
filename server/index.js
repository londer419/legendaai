import express from 'express';
import cors from 'cors';
import multer from 'multer';
import OpenAI from 'openai';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegPath from 'ffmpeg-static';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const app = express();
const port = process.env.PORT || 3001;
const upload = multer({
  dest: os.tmpdir(),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = /video\/(mp4|webm|quicktime|x-matroska)/.test(file.mimetype);
    cb(allowed ? null : new Error('Envie um vídeo MP4, MOV, WEBM ou MKV.'), allowed);
  }
});
ffmpeg.setFfmpegPath(ffmpegPath);
app.use(cors());
app.use(express.json());

const runFfmpeg = (input, output) => new Promise((resolve, reject) => {
  ffmpeg(input).noVideo().audioCodec('libmp3lame').audioBitrate('96k')
    .format('mp3').on('end', resolve).on('error', reject).save(output);
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.post('/api/transcribe', upload.single('video'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Selecione um vídeo primeiro.' });
  if (!process.env.OPENAI_API_KEY) {
    fs.promises.unlink(req.file.path).catch(() => {});
    return res.status(503).json({ error: 'Configure OPENAI_API_KEY no arquivo .env do servidor.' });
  }
  const audioPath = path.join(os.tmpdir(), `legendaai-${randomUUID()}.mp3`);
  try {
    await runFfmpeg(req.file.path, audioPath);
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const transcription = await client.audio.transcriptions.create({
      file: fs.createReadStream(audioPath),
      model: 'whisper-1',
      response_format: 'verbose_json',
      timestamp_granularities: ['segment']
    });
    const segments = (transcription.segments || []).map(s => ({
      start: s.start, end: s.end, text: (s.text || '').trim()
    }));
    res.json({ language: transcription.language, text: transcription.text, segments });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message || 'Não foi possível gerar as legendas.' });
  } finally {
    fs.promises.unlink(req.file.path).catch(() => {});
    fs.promises.unlink(audioPath).catch(() => {});
  }
});
app.use((err, _req, res, _next) => res.status(400).json({ error: err.message || 'Erro ao processar o arquivo.' }));
app.listen(port, () => console.log(`LegendaAI API rodando na porta ${port}`));