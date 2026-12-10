// Cliente do serviço de extração de melodia (pasta melody-service/, Python):
// separa a voz da mixagem com Demucs e rastreia a altura com CREPE, no
// servidor. O navegador só manda o áudio (ou o link da prévia) e acompanha
// o progresso — o usuário não precisa fazer nada.
//
// Configuração: NEXT_PUBLIC_MELODY_SERVICE_URL (ex:
// https://seu-usuario-kalimba-melodia.hf.space). Sem essa variável, o app
// continua usando a transcrição no navegador (Basic Pitch) como antes.
//
// NEXT_PUBLIC_MELODY_SERVICE_API_KEY (opcional): enviada no header
// `X-Melody-Key`. Como é NEXT_PUBLIC_*, fica visível no bundle do navegador —
// é só um segredo compartilhado pra desencorajar abuso da fila do serviço,
// não uma barreira de segurança real (qualquer um que inspecione o bundle a
// vê). Mesmo nível de proteção do resto do projeto.

import { parseMidiToSong } from "./midi-import";
import { fitToTineRange, notesToMidiBuffer, stretchToNextOnset, type MelodyNote } from "./melody-notes";
import type { TineCount } from "./kalimba-theory";
import type { Song } from "./types";

const SERVICE_URL = process.env.NEXT_PUBLIC_MELODY_SERVICE_URL?.replace(/\/+$/, "") ?? "";
const SERVICE_API_KEY = process.env.NEXT_PUBLIC_MELODY_SERVICE_API_KEY ?? "";
const POLL_MS = 1500;
// Música inteira em CPU gratuita pode levar alguns minutos; acima disso desistimos.
const TIMEOUT_MS = 8 * 60 * 1000;

export function melodyServiceConfigured(): boolean {
  return SERVICE_URL.length > 0;
}

/** Erro do próprio áudio (não adianta tentar outro método) vs. serviço fora do ar. */
export class MelodyAudioError extends Error {}

interface ServiceNote {
  pitch: number;
  start: number;
  duration: number;
  confidence: number;
}

interface ServiceResult {
  notes: ServiceNote[];
  bpm: number;
  stem: "vocals" | "other" | "mix";
  durationSeconds: number;
  truncated: boolean;
}

interface JobStatus {
  status: "queued" | "running" | "done" | "error";
  stage?: string;
  progress?: number;
  position?: number;
  result?: ServiceResult;
  error?: string;
}

export interface ExtractProgress {
  stage: string;
  fraction: number;
}

async function readJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (data as { detail?: string } | null)?.detail;
    if (res.status >= 400 && res.status < 500 && typeof message === "string") {
      throw new MelodyAudioError(message);
    }
    throw new Error(`Serviço de melodia respondeu ${res.status}`);
  }
  return data as T;
}

async function runJob(
  body: { file: Blob; fileName: string } | { url: string },
  onProgress?: (p: ExtractProgress) => void,
): Promise<ServiceResult> {
  if (!SERVICE_URL) throw new Error("Serviço de melodia não configurado.");

  onProgress?.({ stage: "Enviando o áudio", fraction: 0.01 });
  const authHeaders: Record<string, string> = SERVICE_API_KEY ? { "X-Melody-Key": SERVICE_API_KEY } : {};
  let createRes: Response;
  if ("file" in body) {
    const form = new FormData();
    form.append("file", body.file, body.fileName);
    createRes = await fetch(`${SERVICE_URL}/jobs`, { method: "POST", body: form, headers: authHeaders });
  } else {
    createRes = await fetch(`${SERVICE_URL}/jobs`, {
      method: "POST",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ url: body.url }),
    });
  }
  const { id } = await readJson<{ id: string }>(createRes);

  const started = Date.now();
  while (Date.now() - started < TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    const job = await readJson<JobStatus>(await fetch(`${SERVICE_URL}/jobs/${id}`));
    if (job.status === "done" && job.result) return job.result;
    if (job.status === "error") throw new MelodyAudioError(job.error ?? "Falha ao extrair a melodia.");
    const stage =
      job.status === "queued" && (job.position ?? 0) > 1
        ? `Na fila (${job.position}º)`
        : (job.stage ?? "Processando");
    onProgress?.({ stage, fraction: job.progress ?? 0 });
  }
  throw new Error("A extração da melodia demorou demais.");
}

export function resultToSong(result: ServiceResult, tineCount: TineCount, title: string): Song {
  // Notas com confiança muito baixa costumam ser respiração/ruído residual.
  const notes: MelodyNote[] = result.notes
    .filter((n) => n.confidence >= 0.35)
    .map((n) => ({
      pitchMidi: n.pitch,
      startTimeSeconds: n.start,
      durationSeconds: n.duration,
      amplitude: Math.min(1, n.confidence),
    }));
  if (notes.length === 0) throw new MelodyAudioError("Não encontrei uma melodia clara nesse áudio.");

  const fitted = fitToTineRange(stretchToNextOnset(notes), tineCount);
  const song = parseMidiToSong(notesToMidiBuffer(fitted, result.bpm), tineCount, title);

  const origem =
    result.stem === "vocals"
      ? "a voz foi separada dos instrumentos e a melodia cantada foi transcrita"
      : result.stem === "other"
        ? "não achamos voz, então transcrevemos o instrumento solista"
        : "a melodia foi transcrita direto do áudio";
  const detalhes = (song.aviso ?? "")
    .replace(/^Importado de um arquivo MIDI, sem precisar transpor o tom\.\s*/, "")
    .replace(/^Importado de um arquivo MIDI, transposto/, "Transposto")
    .replace(/\s*O arquivo tem mais de uma faixa[^.]*\.?/, "");
  song.aviso = `Extraído automaticamente: ${origem}. ${detalhes}${
    result.truncated ? " Áudio longo: só o começo foi processado." : ""
  }`.trim();
  song.accuracy = "approximate";
  return song;
}

export async function extractMelodyFromFile(
  file: Blob,
  fileName: string,
  tineCount: TineCount,
  onProgress?: (p: ExtractProgress) => void,
): Promise<Song> {
  const result = await runJob({ file, fileName }, onProgress);
  return resultToSong(result, tineCount, fileName.replace(/\.[^/.]+$/, ""));
}

export async function extractMelodyFromUrl(
  url: string,
  title: string,
  tineCount: TineCount,
  onProgress?: (p: ExtractProgress) => void,
): Promise<Song> {
  const result = await runJob({ url }, onProgress);
  return resultToSong(result, tineCount, title);
}
