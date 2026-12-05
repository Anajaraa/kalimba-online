// Renderiza a música offline (fora do tempo real) e codifica em MP3
// no próprio navegador, sem precisar de servidor.

import { Mp3Encoder } from "@breezystack/lamejs";
import { loadInstrument, type SoundfontId } from "./audio";
import { songTimeline } from "./song-timeline";
import type { Song } from "./types";

const SAMPLE_RATE = 44100;
const MP3_BITRATE_KBPS = 128;
const ENCODE_BLOCK_SIZE = 1152;

function floatTo16BitPCM(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    output[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return output;
}

export async function renderSongToMp3(
  song: Song,
  rootMidi = 60,
  soundfont?: SoundfontId,
): Promise<Blob> {
  const { notes, durationSec } = songTimeline(song, rootMidi);

  const ctx = new OfflineAudioContext(1, Math.ceil(durationSec * SAMPLE_RATE), SAMPLE_RATE);
  const play = await loadInstrument(ctx, ctx.destination, soundfont);
  for (const note of notes) {
    play(note.freq, note.startSec);
  }
  const buffer = await ctx.startRendering();
  const pcm = floatTo16BitPCM(buffer.getChannelData(0));

  const encoder = new Mp3Encoder(1, SAMPLE_RATE, MP3_BITRATE_KBPS);
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < pcm.length; i += ENCODE_BLOCK_SIZE) {
    const block = pcm.subarray(i, i + ENCODE_BLOCK_SIZE);
    const mp3buf = encoder.encodeBuffer(block);
    if (mp3buf.length > 0) chunks.push(new Uint8Array(mp3buf));
  }
  const tail = encoder.flush();
  if (tail.length > 0) chunks.push(new Uint8Array(tail));

  return new Blob(chunks as BlobPart[], { type: "audio/mpeg" });
}
