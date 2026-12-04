<div align="center">

# 🌟 Kalimba Online

**Uma kalimba virtual no navegador — toque, aprenda, grave e exporte, sem instalar nada.**

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-38BDF8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Deployed on Vercel](https://img.shields.io/badge/Deploy-Vercel-black?logo=vercel)](https://kalimba-online.vercel.app)

### 🔗 [kalimba-online.vercel.app](https://kalimba-online.vercel.app)

![Kalimba Online — tela inicial](docs/screenshot-hero.png)

</div>

---

## 🇧🇷 Português

Projeto pessoal construído do zero: um instrumento de kalimba inteiramente simulado no navegador — **nenhum sample de áudio**, cada nota é sintetizada em tempo real com a Web Audio API. Em volta do instrumento, um conjunto de ferramentas de ensino e composição: cifra gerada por IA a partir do nome de uma música (ou de um link do Spotify/YouTube), importação de arquivos MIDI, gravação livre do que você toca com exportação em MP3/vídeo, e um modo de prática nota a nota.

### ✨ Funcionalidades

- **Kalimba tocável** em 8, 17 ou 21 palhetas, por clique/toque ou teclado, com layout visual em formato de estrela.
- **Cifra gerada por IA**: digite o nome de uma música (ou cole um link do Spotify/YouTube) e um modelo de linguagem transcreve a melodia principal, grau a grau, encaixada nas notas da kalimba escolhida.
- **Importação de MIDI**: suba um `.mid` e a melodia é remapeada com fidelidade total ao original, respeitando o alcance físico do instrumento.
- **Modo Ouvir / Praticar**: reproduz a cifra nota a nota com controle de velocidade, ou espera você acertar cada palheta no seu ritmo.
- **Gravação livre** (até 1 minuto): grave o que você tocar, salve localmente e reproduza depois.
- **Exportação de gravações** em **MP3** (renderização offline + encoding no próprio navegador) e **vídeo MP4/WebM** (visualização em canvas sincronizada com o áudio real).
- **Catálogo de músicas prontas** e biblioteca pessoal de gravações, tudo persistido no `localStorage`.

### 🧠 Destaques técnicos

| Área | O que tem de interessante |
|---|---|
| **Síntese de áudio** | Nenhum sample: cada palheta é um par de osciladores (fundamental triangular + harmônico senoidal) com envelopes de ganho e filtro passa-baixa, modelando o timbre metálico/percussivo da kalimba via Web Audio API pura. |
| **IA generativa estruturada** | Geração de cifra via [AI SDK](https://ai-sdk.dev) com *structured output* (schema Zod) e um prompt em múltiplas etapas (lembrar acordes → desenhar contorno melódico → só então codificar em graus), evitando o problema comum de IA "inventar uma escala genérica". |
| **Resolução de links sem API key** | Links do Spotify/YouTube são resolvidos via seus endpoints públicos de oEmbed, sem precisar de credenciais de API nem backend adicional. |
| **Exportação de áudio no cliente** | A gravação é renderizada offline com `OfflineAudioContext` e codificada em MP3 inteiramente no navegador (sem round-trip a servidor), usando um encoder LAME compilado para JS. |
| **Exportação de vídeo no cliente** | Captura de vídeo via `canvas.captureStream()` + `MediaRecorder`, com negociação automática do melhor codec suportado pelo navegador (MP4 quando disponível, WebM como fallback), sincronizado em tempo real com o grafo de áudio. |
| **Importação de MIDI** | Parsing com [`@tonejs/midi`](https://www.npmjs.com/package/@tonejs/midi) e remapeamento de registro para encaixar qualquer melodia no alcance físico da kalimba selecionada. |
| **Zero bibliotecas de UI** | Toda a interface (incluindo a estrela de vidro em SVG com gradientes e reflexos) é construída à mão com Tailwind CSS v4 — sem component libraries. |

### 🛠️ Stack

Next.js 16 (App Router + Turbopack) · React 19 · TypeScript (strict) · Tailwind CSS v4 · [AI SDK](https://ai-sdk.dev) · Web Audio API · `@tonejs/midi` · `@breezystack/lamejs` · Vercel

### 📸 Em uso

![Modo de prática com cifra carregada](docs/screenshot-teach.png)

### 🚀 Rodando localmente

```bash
npm install
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000). Para a geração de cifra por IA funcionar localmente, configure as variáveis de ambiente de modelo exigidas pelo [AI SDK](https://ai-sdk.dev/docs/foundations/providers-and-models) (em produção, isso roda via Vercel AI Gateway).

### 👩‍💻 Autora

Feito por **[Anajara Lucas](https://github.com/Anajaraa)**, com auxílio do Claude Code.

---

## 🇬🇧 English

A personal project built from scratch: a fully browser-simulated kalimba instrument — **no audio samples at all**, every note is synthesized in real time with the Web Audio API. Around the instrument sits a small set of learning and composing tools: AI-generated tablature from a song name (or a Spotify/YouTube link), MIDI import, free-hand recording with MP3/video export, and a note-by-note practice mode.

### ✨ Features

- **Playable kalimba** with 8, 17, or 21 tines, by click/tap or keyboard, laid out visually as a glass star.
- **AI-generated tablature**: type a song name (or paste a Spotify/YouTube link) and a language model transcribes the main melody, degree by degree, fitted to the selected kalimba's notes.
- **MIDI import**: upload a `.mid` file and the melody is remapped with full fidelity to the original, respecting the instrument's physical range.
- **Listen / Practice modes**: auto-play the tab note by note with adjustable speed, or wait for you to hit each tine at your own pace.
- **Free-hand recording** (up to 1 minute): record whatever you play, save it locally, and play it back later.
- **Recording export** to **MP3** (offline rendering + in-browser encoding) and **MP4/WebM video** (canvas visualization synced to the real audio).
- **Built-in song catalog** plus a personal recordings library, all persisted in `localStorage`.

### 🧠 Technical highlights

| Area | What's interesting about it |
|---|---|
| **Audio synthesis** | No samples: each tine is a pair of oscillators (triangular fundamental + sine harmonic) with gain envelopes and a low-pass filter, modeling the kalimba's metallic/percussive timbre with pure Web Audio API. |
| **Structured generative AI** | Tablature generation via the [AI SDK](https://ai-sdk.dev) with structured output (Zod schema) and a multi-step prompt (recall the chords → draw the melodic contour → only then encode as scale degrees), avoiding the common failure mode of LLMs defaulting to a generic scale run. |
| **Key-free link resolution** | Spotify/YouTube links are resolved through their public oEmbed endpoints — no API credentials, no extra backend. |
| **Client-side audio export** | Recordings are rendered offline with `OfflineAudioContext` and encoded to MP3 entirely in the browser (no server round-trip), using a JS-compiled LAME encoder. |
| **Client-side video export** | Video capture via `canvas.captureStream()` + `MediaRecorder`, auto-negotiating the best codec the browser supports (MP4 where available, WebM as fallback), synced in real time with the live audio graph. |
| **MIDI import** | Parsed with [`@tonejs/midi`](https://www.npmjs.com/package/@tonejs/midi) and register-remapped to fit any melody into the selected kalimba's physical range. |
| **Zero UI libraries** | The entire interface — including the SVG glass star with gradients and reflections — is hand-built with Tailwind CSS v4, no component library involved. |

### 🛠️ Stack

Next.js 16 (App Router + Turbopack) · React 19 · TypeScript (strict) · Tailwind CSS v4 · [AI SDK](https://ai-sdk.dev) · Web Audio API · `@tonejs/midi` · `@breezystack/lamejs` · Vercel

### 🚀 Running locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). For AI tablature generation to work locally, configure the model environment variables required by the [AI SDK](https://ai-sdk.dev/docs/foundations/providers-and-models) (in production this runs through Vercel AI Gateway).

### 👩‍💻 Author

Built by **[Anajara Lucas](https://github.com/Anajaraa)**, with help from Claude Code.
