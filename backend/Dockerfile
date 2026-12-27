FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
    libreoffice-impress libreoffice-writer libreoffice-calc \
    poppler-utils tesseract-ocr tesseract-ocr-eng \
    fonts-liberation fonts-dejavu libgl1 libglib2.0-0 libgomp1 \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
ARG CPU_ONLY=false
# A small CPU VPS still needs semantic retrieval, but has no GPU runtime.
RUN if [ "$CPU_ONLY" = true ]; then \
        torch_version="$(sed -n 's/^torch==//p' requirements.txt)" && \
        python -m pip install --no-cache-dir --no-deps --index-url https://download.pytorch.org/whl/cpu "torch==${torch_version}+cpu" || exit 1; \
    fi && \
    python -m pip install --no-cache-dir -r requirements.txt && python -m pip check
COPY . .
RUN useradd --create-home emby && chown -R emby:emby /app
USER emby
CMD ["bash", "render_start.sh", "combined"]
