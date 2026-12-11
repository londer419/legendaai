# LegendaAI

Aplicação web para gerar legendas automáticas sincronizadas a partir de vídeos.

## Recursos
- Upload de vídeos MP4, MOV, WEBM e MKV.
- Extração de áudio no servidor e transcrição com timestamps usando OpenAI Whisper.
- Prévia do vídeo com legenda sincronizada.
- Ajustes visuais de tamanho, cor, posição e negrito.
- Exportação das legendas em arquivo SRT.
- Interface responsiva para celular e computador.

## Requisitos
- Node.js 20 ou superior.
- Chave de API da OpenAI com acesso à transcrição.

## Executar localmente
1. Instale as dependências: `npm install`.
2. Copie `.env.example` para `.env` e preencha `OPENAI_API_KEY`.
3. Execute `npm run dev`.
4. Abra `http://localhost:5173`.

O Vite encaminha as chamadas `/api` ao servidor Express durante o desenvolvimento.

## Produção
Execute `npm run build` e inicie o servidor com `npm start`. Sirva a pasta `dist` pelo mesmo domínio/API ou configure um proxy reverso para o Express.

## Observações
- O vídeo é enviado ao servidor para extrair o áudio; configure limites de upload e armazenamento temporário adequados ao seu ambiente.
- A chave da API fica exclusivamente no servidor, nunca no navegador.
- Nesta versão, o download é SRT. A prévia mostra a legenda sobre o vídeo, mas ainda não gera um novo MP4 com as legendas permanentemente gravadas (burn-in).
