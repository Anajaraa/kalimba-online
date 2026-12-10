"""API HTTP do serviço de extração de melodia.

POST /jobs            multipart `file` (áudio do usuário)  OU  JSON {"url": "<prévia do iTunes>"}
                      -> {"id": "...", "status": "queued"}
                      Requer header `X-Melody-Key` se MELODY_SERVICE_API_KEY estiver
                      configurada; limitado a MELODY_SERVICE_RATE_LIMIT_PER_MIN por IP.
GET  /jobs/{id}       -> {"status": "queued|running|done|error", "stage", "progress", "result"|"error"}
GET  /health          -> {"ok": true}

Processa uma música por vez (fila), pra não estourar memória numa máquina
pequena. Jobs terminados ficam guardados por 15 minutos.
"""

from __future__ import annotations

import os
import queue
import threading
import time
import traceback
import uuid
from urllib.parse import urljoin, urlparse

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

import pipeline

MAX_UPLOAD_BYTES = int(os.environ.get("MAX_UPLOAD_MB", "40")) * 1024 * 1024
JOB_TTL_SECONDS = 15 * 60

# Só baixamos de hosts conhecidos de prévia de áudio (evita o serviço virar
# um proxy pra qualquer URL — SSRF). Dá pra acrescentar via env.
ALLOWED_HOST_SUFFIXES = tuple(
    s.strip().lower()
    for s in os.environ.get(
        "ALLOWED_AUDIO_HOSTS", "itunes.apple.com,mzstatic.com"
    ).split(",")
    if s.strip()
)

ALLOWED_ORIGINS = [
    o.strip()
    for o in os.environ.get(
        "ALLOWED_ORIGINS", "https://kalimba-online.vercel.app,http://localhost:3000"
    ).split(",")
    if o.strip()
]

# Segredo compartilhado opcional pra desencorajar uso abusivo da fila por quem
# descobrir a URL pública do Space. Vazio (padrão) = continua aberto, pra não
# travar dev local nem deploys que ainda não configuraram a variável — mesmo
# padrão "opcional" usado em ALLOWED_ORIGINS acima.
API_KEY = os.environ.get("MELODY_SERVICE_API_KEY", "").strip()

# Freio simples contra abuso da fila de 1 worker: no máximo N POST /jobs por
# IP por minuto. Não é à prova de spoofing de IP, só um deterrente básico —
# compatível com o nível de ameaça do resto do projeto (ver host_allowed).
RATE_LIMIT_PER_MIN = int(os.environ.get("MELODY_SERVICE_RATE_LIMIT_PER_MIN", "5"))
_rate_lock = threading.Lock()
_rate_hits: dict[str, list[float]] = {}


def check_rate_limit(client_ip: str) -> None:
    if RATE_LIMIT_PER_MIN <= 0:
        return
    now = time.time()
    window_start = now - 60.0
    with _rate_lock:
        hits = [t for t in _rate_hits.get(client_ip, []) if t > window_start]
        if len(hits) >= RATE_LIMIT_PER_MIN:
            _rate_hits[client_ip] = hits
            raise HTTPException(429, "Muitas tentativas. Espere um minuto e tente de novo.")
        hits.append(now)
        _rate_hits[client_ip] = hits


def check_api_key(request: Request) -> None:
    if API_KEY and request.headers.get("X-Melody-Key") != API_KEY:
        raise HTTPException(401, "Chave de acesso ausente ou inválida.")


app = FastAPI(title="Kalimba Online — extração de melodia")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=os.environ.get("ALLOWED_ORIGIN_REGEX", r"https://kalimba-online-.*\.vercel\.app"),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

jobs: dict[str, dict] = {}
jobs_lock = threading.Lock()
work_queue: "queue.Queue[tuple[str, bytes]]" = queue.Queue()


def host_allowed(url: str) -> bool:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not host:
        return False
    return any(host == s or host.endswith("." + s) for s in ALLOWED_HOST_SUFFIXES)


def download_preview(url: str) -> bytes:
    current = url
    with httpx.Client(timeout=30, follow_redirects=False) as client:
        for _ in range(4):
            if not host_allowed(current):
                raise pipeline.AudioError("Endereço de áudio não permitido.")
            with client.stream("GET", current) as res:
                if res.is_redirect:
                    current = urljoin(current, res.headers.get("location", ""))
                    continue
                if res.status_code != 200:
                    raise pipeline.AudioError("Não consegui baixar a prévia de áudio.")
                chunks, size = [], 0
                for chunk in res.iter_bytes():
                    size += len(chunk)
                    if size > MAX_UPLOAD_BYTES:
                        raise pipeline.AudioError("Arquivo de áudio grande demais.")
                    chunks.append(chunk)
                return b"".join(chunks)
    raise pipeline.AudioError("Redirecionamentos demais ao baixar a prévia.")


def update(job_id: str, **fields):
    with jobs_lock:
        if job_id in jobs:
            jobs[job_id].update(fields, updatedAt=time.time())


def worker():
    while True:
        job_id, data = work_queue.get()
        try:
            update(job_id, status="running", stage="Preparando", progress=0.02)
            if not data:
                url = jobs[job_id]["url"]
                update(job_id, stage="Baixando a prévia", progress=0.03)
                data = download_preview(url)
            result = pipeline.extract_melody(
                data,
                on_stage=lambda stage, fraction: update(job_id, stage=stage, progress=fraction),
            )
            update(job_id, status="done", stage="Pronto", progress=1.0, result=result)
        except pipeline.AudioError as err:
            update(job_id, status="error", error=str(err))
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            update(job_id, status="error", error="Falha interna ao extrair a melodia.")
        finally:
            work_queue.task_done()


def cleanup_loop():
    while True:
        time.sleep(60)
        cutoff = time.time() - JOB_TTL_SECONDS
        with jobs_lock:
            for job_id in [k for k, j in jobs.items() if j["updatedAt"] < cutoff and j["status"] in ("done", "error")]:
                del jobs[job_id]
        window_start = time.time() - 60.0
        with _rate_lock:
            for ip in [k for k, hits in _rate_hits.items() if not any(t > window_start for t in hits)]:
                del _rate_hits[ip]


@app.on_event("startup")
def startup():
    threading.Thread(target=worker, daemon=True).start()
    threading.Thread(target=cleanup_loop, daemon=True).start()
    if os.environ.get("PRELOAD_MODELS", "1") == "1":
        threading.Thread(target=pipeline.get_separator, daemon=True).start()


def enqueue(data: bytes, url: str | None) -> dict:
    job_id = uuid.uuid4().hex
    with jobs_lock:
        jobs[job_id] = {
            "status": "queued",
            "stage": "Na fila",
            "progress": 0.0,
            "url": url,
            "updatedAt": time.time(),
            "position": work_queue.qsize() + 1,
        }
    work_queue.put((job_id, data))
    return {"id": job_id, "status": "queued"}


@app.post("/jobs")
async def create_job(request: Request):
    check_api_key(request)
    check_rate_limit(request.client.host if request.client else "unknown")

    content_type = request.headers.get("content-type", "")
    if content_type.startswith("multipart/form-data"):
        form = await request.form()
        upload = form.get("file")
        if upload is None or isinstance(upload, str):
            raise HTTPException(400, "Envie o áudio no campo 'file'.")
        data = await upload.read(MAX_UPLOAD_BYTES + 1)
        if len(data) > MAX_UPLOAD_BYTES:
            raise HTTPException(413, f"Arquivo maior que {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.")
        if not data:
            raise HTTPException(400, "Arquivo vazio.")
        return enqueue(data, None)

    body = await request.json()
    url = body.get("url") if isinstance(body, dict) else None
    if not isinstance(url, str) or not host_allowed(url):
        raise HTTPException(400, "Informe a URL de uma prévia de áudio do iTunes.")
    return enqueue(b"", url)


@app.get("/jobs/{job_id}")
def get_job(job_id: str):
    with jobs_lock:
        job = jobs.get(job_id)
        if not job:
            raise HTTPException(404, "Tarefa não encontrada (pode ter expirado).")
        return {k: v for k, v in job.items() if k not in ("url", "updatedAt")}


@app.get("/health")
def health():
    return {"ok": True, "device": pipeline.DEVICE, "crepe": pipeline.CREPE_MODEL}
