# LegendaAI — versão gratuita

Aplicação web para gerar legendas de vídeos usando reconhecimento de voz local no navegador.

## O que oferece
- Upload de vídeos e arquivos de áudio (limite inicial de 500 MB).
- Extração de áudio no próprio navegador com FFmpeg.wasm.
- Transcrição com Whisper Tiny via Transformers.js e WebAssembly.
- Seleção do idioma, pré-visualização sincronizada e edição dos trechos.
- Exportação de legendas SRT e WebVTT.
- Interface responsiva para celular e computador.

## Custos e privacidade
Não usa a API da OpenAI, não exige chave de API e não cobra por minuto. O processamento do vídeo e da transcrição acontece no dispositivo do usuário. Na primeira utilização, o navegador baixa o modelo Whisper Tiny e os arquivos do FFmpeg de repositórios públicos; isso consome internet e espaço em cache. O desempenho depende da memória, CPU e navegador do dispositivo. O projeto não promete processamento rápido em celulares básicos.

## Executar localmente
```bash
npm install
npm run dev
```

Para gerar a versão de produção:
```bash
npm run build
npm run preview
```

## Publicação
É um site estático e pode ser publicado em hospedagem estática gratuita compatível com Vite, como GitHub Pages (com configuração de build e diretório `dist`) ou Cloudflare Pages. Não precisa de backend próprio.

## Limitações atuais
- Exporta arquivos SRT e VTT; ainda não grava permanentemente as legendas dentro de um novo MP4.
- O modelo Whisper Tiny é compacto, mas pode errar palavras, pontuação e identificação de idioma. Revise as legendas.
- O navegador precisa de memória suficiente para carregar o vídeo, o FFmpeg e o modelo de IA.
- A disponibilidade dos arquivos do modelo e do FFmpeg depende dos respectivos CDNs/repositórios externos.