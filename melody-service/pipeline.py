"""Extração da melodia principal de uma música completa (mixagem).

Etapas:
1. ffmpeg decodifica qualquer formato (mp3, m4a/aac da prévia do iTunes, wav,
   ogg...) para PCM estéreo 44.1kHz.
2. Demucs (htdemucs) separa a mixagem em voz / bateria / baixo / outros.
   Se a voz praticamente não existe (música instrumental), usamos o stem
   "outros", onde normalmente está o instrumento solista.
3. CREPE rastreia a frequência fundamental (F0) do stem escolhido a cada
   10ms — como esse stem é quase monofônico, o rastreamento fica muito mais
   preciso do que tentar achar a melodia no meio da banda inteira.
4. A curva de F0 é segmentada em notas (início, duração, altura MIDI),
   com histerese para não picotar vibrato/portamento em várias notas.
5. O andamento (BPM) é estimado a partir da mixagem original.
"""

from __future__ import annotations

import math
import os
import subprocess
from dataclasses import asdict, dataclass

import numpy as np
import torch

DEMUCS_SR = 44100
CREPE_SR = 16000
HOP_SECONDS = 0.01
CREPE_HOP = int(CREPE_SR * HOP_SECONDS)

# Faixa vocal/instrumental típica de melodia: ~C2 a C6.
FMIN = 65.0
FMAX = 1050.0

MAX_SECONDS = float(os.environ.get("MAX_AUDIO_SECONDS", "360"))
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
# "full" é ~20x mais lento em CPU; nos testes o "tiny" acertou as mesmas notas
# quando roda sobre a voz já separada.
CREPE_MODEL = os.environ.get("CREPE_MODEL", "full" if DEVICE == "cuda" else "tiny")
DEMUCS_MODEL = os.environ.get("DEMUCS_MODEL", "htdemucs")

_separator = None


@dataclass
class Note:
    pitch: int  # nota MIDI
    start: float  # segundos
    duration: float  # segundos
    confidence: float  # 0..1 (periodicidade média do CREPE)


class AudioError(ValueError):
    """Erro "do usuário" (áudio inválido/vazio) — vira HTTP 422."""


# ---------------------------------------------------------------- decodificação


def decode_audio(data: bytes, max_seconds: float = MAX_SECONDS) -> np.ndarray:
    """Decodifica bytes de áudio em float32 estéreo 44.1kHz, shape (2, N)."""
    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "error",
        "-i", "pipe:0",
        "-t", str(max_seconds),
        "-f", "f32le", "-acodec", "pcm_f32le",
        "-ac", "2", "-ar", str(DEMUCS_SR),
        "pipe:1",
    ]
    proc = subprocess.run(cmd, input=data, capture_output=True, timeout=120)
    if proc.returncode != 0 or not proc.stdout:
        raise AudioError("Não consegui ler esse arquivo de áudio. Envie MP3, M4A, WAV ou OGG.")
    pcm = np.frombuffer(proc.stdout, dtype=np.float32)
    pcm = pcm[: len(pcm) - (len(pcm) % 2)].reshape(-1, 2).T.copy()
    if pcm.shape[1] < DEMUCS_SR:  # menos de 1s
        raise AudioError("O áudio é curto demais pra extrair uma melodia.")
    return pcm


# ---------------------------------------------------------------- separação


def get_separator():
    global _separator
    if _separator is None:
        from demucs.pretrained import get_model

        model = get_model(DEMUCS_MODEL)
        model.to(DEVICE).eval()
        _separator = model
    return _separator


def separate(stereo: np.ndarray, model=None) -> dict[str, np.ndarray]:
    """Roda o Demucs e devolve {nome_do_stem: áudio estéreo (2, N)}."""
    from demucs.apply import apply_model

    model = model or get_separator()
    wav = torch.from_numpy(stereo)
    ref = wav.mean(0)
    mean, std = ref.mean(), ref.std() + 1e-8
    wav = (wav - mean) / std
    with torch.inference_mode():
        out = apply_model(
            model, wav[None].to(DEVICE), shifts=1, split=True, overlap=0.25, progress=False
        )[0]
    out = out * std + mean
    return {name: out[i].cpu().numpy() for i, name in enumerate(model.sources)}


def rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(np.square(x)) + 1e-12))


def choose_melody_stem(stems: dict[str, np.ndarray], mix: np.ndarray) -> tuple[str, np.ndarray]:
    """Voz quando ela existe de fato; senão o stem "other" (solista instrumental)."""
    mix_rms = rms(mix)
    vocals = stems.get("vocals")
    if vocals is not None and rms(vocals) >= 0.12 * mix_rms:
        return "vocals", vocals
    if "other" in stems:
        return "other", stems["other"]
    return "vocals", vocals if vocals is not None else mix


# ---------------------------------------------------------------- pitch tracking


def to_mono_16k(stereo: np.ndarray) -> np.ndarray:
    import librosa

    mono = stereo.mean(0).astype(np.float32)
    return librosa.resample(mono, orig_sr=DEMUCS_SR, target_sr=CREPE_SR).astype(np.float32)


def track_pitch(mono16k: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Devolve (midi_por_quadro, periodicidade, loudness_db) a cada 10ms."""
    import torchcrepe

    audio = torch.from_numpy(mono16k)[None]
    with torch.inference_mode():
        f0, periodicity = torchcrepe.predict(
            audio,
            CREPE_SR,
            CREPE_HOP,
            FMIN,
            FMAX,
            CREPE_MODEL,
            decoder=torchcrepe.decode.viterbi,
            return_periodicity=True,
            batch_size=1024,
            device=DEVICE,
            pad=True,
        )
    periodicity = torchcrepe.filter.median(periodicity, 3)
    f0 = torchcrepe.filter.median(f0, 5)
    f0 = f0[0].cpu().numpy()
    periodicity = periodicity[0].cpu().numpy()

    n = len(f0)
    frames = np.zeros(n, dtype=np.float32)
    padded = np.pad(mono16k, (CREPE_HOP, CREPE_HOP))
    for i in range(n):
        seg = padded[i * CREPE_HOP : i * CREPE_HOP + 2 * CREPE_HOP]
        frames[i] = rms(seg) if len(seg) else 0.0
    loud_db = 20 * np.log10(frames + 1e-9)
    loud_db -= loud_db.max() if len(loud_db) else 0.0

    midi = 69 + 12 * np.log2(np.maximum(f0, 1e-6) / 440.0)
    return midi, periodicity, loud_db


# ---------------------------------------------------------------- segmentação


def segment_notes(
    midi: np.ndarray,
    periodicity: np.ndarray,
    loud_db: np.ndarray,
    *,
    voicing_threshold: float = 0.45,
    silence_db: float = -38.0,
    change_frames: int = 4,
    min_note_seconds: float = 0.08,
    max_gap_frames: int = 2,
    onset_db: float = 6.0,
) -> list[Note]:
    """Transforma a curva de F0 em notas discretas.

    - quadro é "vozeado" se o CREPE tem confiança e o som não é silêncio;
    - a nota atual só muda de altura quando a nova altura se mantém por
      `change_frames` quadros (histerese contra vibrato/portamento);
    - buracos curtos (<= max_gap_frames) não quebram a nota;
    - um salto brusco de volume no meio de uma nota estável marca uma nova
      sílaba (notas repetidas, comuns em melodia vocal).
    """
    n = len(midi)
    voiced = (periodicity >= voicing_threshold) & (loud_db >= silence_db)

    notes: list[Note] = []
    cur_start = None
    cur_pitch = None
    cur_frames: list[int] = []
    cand_pitch = None
    cand_count = 0
    gap = 0

    def close(end_frame: int):
        nonlocal cur_start, cur_pitch, cur_frames
        if cur_start is None or not cur_frames:
            cur_start, cur_pitch, cur_frames = None, None, []
            return
        dur = (end_frame - cur_start) * HOP_SECONDS
        if dur >= min_note_seconds:
            pitch = int(round(float(np.median(midi[cur_frames]))))
            conf = float(np.mean(periodicity[cur_frames]))
            notes.append(Note(pitch, round(cur_start * HOP_SECONDS, 3), round(dur, 3), round(conf, 3)))
        cur_start, cur_pitch, cur_frames = None, None, []

    for i in range(n):
        if not voiced[i]:
            gap += 1
            if cur_start is not None and gap > max_gap_frames:
                close(i - gap + 1)
            cand_pitch, cand_count = None, 0
            continue

        q = int(round(float(midi[i])))
        if cur_start is None:
            cur_start, cur_pitch, cur_frames = i, q, [i]
            gap = 0
            continue
        gap = 0

        # nova sílaba na mesma altura: volume sobe bruscamente
        if (
            i >= 3
            and len(cur_frames) * HOP_SECONDS >= min_note_seconds
            and loud_db[i] - loud_db[i - 3] >= onset_db
        ):
            close(i)
            cur_start, cur_pitch, cur_frames = i, q, [i]
            cand_pitch, cand_count = None, 0
            continue

        if abs(midi[i] - cur_pitch) <= 0.6:
            cur_frames.append(i)
            cand_pitch, cand_count = None, 0
            continue

        if cand_pitch == q:
            cand_count += 1
        else:
            cand_pitch, cand_count = q, 1
        if cand_count >= change_frames:
            change_at = i - change_frames + 1
            cur_frames = [f for f in cur_frames if f < change_at]
            close(change_at)
            cur_start, cur_pitch = change_at, q
            cur_frames = list(range(change_at, i + 1))
            cand_pitch, cand_count = None, 0

    if cur_start is not None:
        close(n - gap if gap else n)

    return clean_octave_glitches(notes)


def clean_octave_glitches(notes: list[Note]) -> list[Note]:
    """Corrige notas curtas isoladas que saltaram exatamente uma oitava (erro clássico de F0)."""
    out = [Note(**asdict(n)) for n in notes]
    for i in range(1, len(out) - 1):
        prev_p, cur, next_p = out[i - 1].pitch, out[i], out[i + 1].pitch
        if cur.duration > 0.25:
            continue
        for shift in (-12, 12):
            fixed = cur.pitch + shift
            if abs(fixed - prev_p) <= 4 and abs(fixed - next_p) <= 4 and abs(cur.pitch - prev_p) >= 9:
                cur.pitch = fixed
                break
    return out


# ---------------------------------------------------------------- andamento


def estimate_bpm(stereo: np.ndarray) -> float:
    import librosa

    mono = stereo.mean(0).astype(np.float32)
    y = librosa.resample(mono, orig_sr=DEMUCS_SR, target_sr=22050)
    tempo, _ = librosa.beat.beat_track(y=y, sr=22050)
    bpm = float(np.atleast_1d(tempo)[0]) if np.size(tempo) else 0.0
    if not math.isfinite(bpm) or bpm <= 0:
        return 100.0
    while bpm > 160:
        bpm /= 2
    while bpm < 60:
        bpm *= 2
    return round(bpm, 1)


# ---------------------------------------------------------------- orquestração


def extract_melody(
    data: bytes,
    *,
    separator=None,
    skip_separation: bool = False,
    on_stage=lambda stage, fraction: None,
) -> dict:
    on_stage("Lendo o áudio", 0.05)
    mix = decode_audio(data)
    duration = mix.shape[1] / DEMUCS_SR

    if skip_separation:
        stem_name, stem = "mix", mix
    else:
        on_stage("Separando a voz dos instrumentos", 0.15)
        stems = separate(mix, separator)
        stem_name, stem = choose_melody_stem(stems, mix)

    on_stage("Rastreando a melodia", 0.75)
    midi, periodicity, loud_db = track_pitch(to_mono_16k(stem))
    on_stage("Montando as notas", 0.92)
    notes = segment_notes(midi, periodicity, loud_db)
    if not notes:
        raise AudioError("Não encontrei uma melodia clara nesse áudio.")

    return {
        "notes": [asdict(n) for n in notes],
        "bpm": estimate_bpm(mix),
        "stem": stem_name,
        "durationSeconds": round(duration, 2),
        "truncated": duration >= MAX_SECONDS - 0.05,
    }
