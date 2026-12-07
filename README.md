# PostLab

PostLab lets you test LinkedIn drafts against a simulated audience, compare versions, and calibrate future estimates with published results.

## Run on your computer

Download or clone this repository. Open a terminal in the repository folder, start Docker Desktop (or Docker Engine with Compose), then run:

```sh
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). The first run installs the dependencies for LinkedIn export import and English screenshot OCR. No account or API key is required. Press Ctrl+C to stop the server.

If port 3000 is in use, create a file named `.env` next to `compose.yaml` containing `POSTLAB_PORT=3001`, rerun the command, and open [http://localhost:3001](http://localhost:3001).

## Run with Python

Use Python 3.10 or newer. Install Tesseract and its English language data if you want to import screenshots. On macOS, install Tesseract with `brew install tesseract`. On Debian or Ubuntu, install `tesseract-ocr` and `tesseract-ocr-eng`.

macOS or Linux:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python server.py --host 127.0.0.1
```

Windows PowerShell:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe server.py --host 127.0.0.1
```

Open [http://localhost:3000](http://localhost:3000). To enable screenshot import on Windows, install Tesseract with English language data and put its installation folder on your PATH. Add `--port 3001` to the server command if port 3000 is occupied.

## Using PostLab

- Under **Audience Profiles**, enter past post averages or import a LinkedIn account archive and a per-post analytics export.
- Under **Simulator**, enter post text, select a goal, and optionally attach media. Open **How this estimate was made** to see which inputs the model used.
- Under **Test History**, compare versions. Under **Actual Results**, log published metrics manually or import an analytics screenshot.

Profiles, drafts, media, and results are stored in the browser for the local site address. Export and screenshot files are processed by the local server. The estimates are heuristic and the model uses media format as an input.
