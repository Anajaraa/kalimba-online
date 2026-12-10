---
title: Kalimba Melodia
emoji: 🎼
colorFrom: pink
colorTo: yellow
sdk: docker
app_port: 7860
pinned: false
---

# Serviço de extração de melodia — Kalimba Online

Recebe uma música completa (mixagem com voz + banda) e devolve só a **melodia
principal** como notas, para o site transformar em cifra de kalimba.

```
áudio (MP3 do usuário ou prévia do iTunes)
  → ffmpeg (decodifica qualquer formato)
  → Demucs htdemucs (separa voz / bateria / baixo / outros)
  → escolhe a voz (ou o instrumento solista, se a música for instrumental)
  → CREPE (altura da voz a cada 10ms)
  → segmentação em notas (com histerese pra vibrato e detecção de sílabas repetidas)
  → { notes: [{pitch, start, duration, confidence}], bpm, stem }
```

Por que separar antes: nos testes com áudio sintético, rastrear a melodia em
cima da mixagem inteira (com acordes na mesma região da voz) acertou 62% das
notas; depois da separação (só resíduo de instrumento), 100%.

## Deploy grátis no Hugging Face Spaces

1. Crie uma conta em huggingface.co → **New Space** → SDK **Docker** → hardware
   **CPU basic (free)**.
2. Envie o conteúdo desta pasta (`melody-service/`) para o repositório do Space
   (`git clone` do Space, copie os arquivos, `git push`). O build baixa os pesos
   do Demucs uma vez (~80 MB).
3. Em **Settings → Variables**, se quiser, ajuste `ALLOWED_ORIGINS` (padrão já
   inclui `https://kalimba-online.vercel.app` e `http://localhost:3000`). Pra
   dificultar que estranhos usem a fila, defina também `MELODY_SERVICE_API_KEY`
   com um valor aleatório (vira **Secret** no Space).
4. Copie a URL pública do Space (algo como
   `https://SEU-USUARIO-kalimba-melodia.hf.space`) e configure na Vercel:
   `NEXT_PUBLIC_MELODY_SERVICE_URL=https://SEU-USUARIO-kalimba-melodia.hf.space`.
   Se definiu `MELODY_SERVICE_API_KEY` no passo 3, configure também
   `NEXT_PUBLIC_MELODY_SERVICE_API_KEY` na Vercel com o **mesmo** valor → redeploy.

O Space gratuito "dorme" depois de um tempo sem uso; a primeira música depois
disso espera ~1 min a mais para acordar. Na CPU gratuita (2 vCPUs), uma prévia
de 30s leva uns 30–60s e uma música inteira de 3–4 min leva uns 2–4 min.
Com GPU o CREPE passa a usar o modelo `full` automaticamente e tudo fica
bem mais rápido.

Também roda em qualquer lugar com Docker (Render, Railway, Fly.io, uma VM):

```bash
docker build -t kalimba-melodia .
docker run -p 7860:7860 kalimba-melodia
```

## API

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| POST | `/jobs` | multipart `file` (áudio, até 40 MB) **ou** JSON `{"url": "<prévia iTunes>"}` | `{id, status}` |
| GET | `/jobs/{id}` | — | `{status, stage, progress, result?, error?}` |
| GET | `/health` | — | `{ok, device, crepe}` |

Só URLs de `*.itunes.apple.com` e `*.mzstatic.com` são aceitas (evita usar o
serviço como proxy para qualquer endereço).

`POST /jobs` é limitado por IP (`MELODY_SERVICE_RATE_LIMIT_PER_MIN`, padrão 5
por minuto) e, se `MELODY_SERVICE_API_KEY` estiver configurada, exige o header
`X-Melody-Key` com o mesmo valor (senão responde `401`). `GET /jobs/{id}` e
`GET /health` continuam abertos — o primeiro já exige saber o UUID do job, e o
segundo precisa ficar livre para pings de monitoramento/"acordar" o Space.

## Variáveis de ambiente

| Variável | Padrão | Para quê |
|---|---|---|
| `ALLOWED_ORIGINS` | site da Vercel + localhost | CORS |
| `MAX_AUDIO_SECONDS` | `360` | corta áudios mais longos |
| `MAX_UPLOAD_MB` | `40` | tamanho máximo do upload |
| `CREPE_MODEL` | `tiny` em CPU, `full` em GPU | precisão × velocidade do rastreamento |
| `DEMUCS_MODEL` | `htdemucs` | modelo de separação |
| `MELODY_SERVICE_API_KEY` | (vazio = aberto) | se definida, `POST /jobs` exige header `X-Melody-Key` igual a este valor — freio simples contra quem descobrir a URL do Space |
| `MELODY_SERVICE_RATE_LIMIT_PER_MIN` | `5` | máximo de `POST /jobs` por IP por minuto (`0` desativa) |
