# Imagem pronta pra Hugging Face Spaces (SDK "docker", porta 7860) —
# também roda em Render, Railway, Fly.io ou qualquer VM com Docker.
FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user PATH=/home/user/.local/bin:$PATH \
    TORCH_HOME=/home/user/.cache/torch OMP_NUM_THREADS=2
WORKDIR /home/user/app

COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

# Baixa os pesos do Demucs no build, pra primeira música não esperar o download.
RUN python -c "from demucs.pretrained import get_model; get_model('htdemucs')"

COPY --chown=user pipeline.py app.py ./

EXPOSE 7860
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "7860"]
