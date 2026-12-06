FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    fonts-noto-core \
    fonts-dejavu-core \
    libgl1 \
    libglib2.0-0 \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

COPY apps/api/requirements.txt ./requirements.txt
COPY apps/api/requirements-worker.txt ./requirements-worker.txt
RUN pip install --upgrade pip && pip install -r requirements.txt -r requirements-worker.txt

COPY apps/api ./

RUN mkdir -p /tmp/media && adduser --disabled-password --gecos "" workeruser && chown -R workeruser:workeruser /app /tmp/media
USER workeruser

CMD ["dramatiq", "app.workers.tasks", "--processes", "2", "--threads", "2"]
