FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt

COPY --chmod=644 analytics.py linkedin_import.py server.py ./
COPY --chmod=644 app.js index.html media.mjs model.mjs styles.css ./

USER 10001:10001
EXPOSE 3000
CMD ["python", "server.py"]
