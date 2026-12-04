# IndexLab — Summary & Vector Indexing Workbench

A cross-platform (Windows, macOS, Linux) document indexing and RAG workbench that builds both a hierarchical **Summary Index** and a LlamaIndex-compatible **Vector Index** stored in **ChromaDB** (or the built-in local collection store), with interactive similarity graphs, a `RouterQueryEngine` reasoning lab, criteria-based multi-provider model selection, and Windows-ready **`example2.py`** Python interoperability.

---

## Features

- **Multi-Format & Multi-Document Ingestion**: Upload and batch-index up to 25 files per run (`.pdf`, `.docx`, `.txt`, `.md`, `.csv`, `.json`, and source code files `.py`, `.ts`, `.tsx`, `.js`, `.go`, `.rs`, `.java`, `.c`, `.cpp`, `.sql`, `.yaml`, etc.) into a shared ChromaDB collection.
- **Live Chunk Tuning**: Interactive controls for **Sentence Splitter**, **Fixed Window**, and **Heading / Code** strategies with configurable chunk size (`256–2048`) and overlap (`0–400`), generating deterministic `{docHash}-{i}` node IDs.
- **Dual Index Construction**:
  - **Summary Index**: Executive abstract, `tree_summarize` synthesis, key themes, and expandable section nodes linked to source chunks.
  - **Vector Index**: Dense embeddings stored with LlamaIndex `TextNode` metadata (`_node_content`, `_node_type`, `document_id`, `ref_doc_id`) and optional `rag-{sha256[:56]}` fingerprint collection names matching `chroma_store.py`.
- **Interactive Similarity Graphs**:
  - **2D PCA Vector Projection** with live query vector overlay and adjustable cosine-similarity edge threshold.
  - **Pairwise Cosine Similarity Matrix** heatmap and searchable LlamaIndex record inspector.
- **RouterQueryEngine & Multi-Doc LLM Reasoning**: Mirrors `example2.py`'s `RouterQueryEngine` (`RouteChoice` 1 = Summary Tool vs. 2 = Chroma Vector Tool) with metadata filters (`recordType`, `fileName`), Top-K / min-similarity sliders, structured reasoning steps, and cited source nodes.
- **Multi-Provider & Cost/Criteria Routing**:
  - **Google Gemini** (`gemini-3.1-flash-lite`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-embedding-2`)
  - **AICredits API Gateway** (`https://api.aicredits.in/v1`, with live `/v1/models` catalog discovery)
  - **Local Ollama** (`http://localhost:11434`, e.g., `qwen2.5:3b` + `nomic-embed-text` for zero API cost)
  - **OpenAI-Compatible Endpoints**
  - Auto-select presets: *Lowest Cost*, *Balanced*, *Deep Reasoning*, *Local Zero-Cost*, or *Manual Override*.
- **Browser Persistence & Portability**: Automatic browser IndexedDB persistence plus one-click JSON export/import and Windows-safe Python bundle downloads (`example2.py`, `chroma_store.py`, `hydrate_chroma.py`, `requirements.txt`).

---

## Prerequisites

- **Node.js** `>= 20.x`
- **Python** `>= 3.10` *(optional, required only if running `example2.py` or a local Python Chroma server)*

---

## Quick Start (Windows, macOS, Linux)

### 1. Install Dependencies

```powershell
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in the keys for the providers you plan to use:

- **Windows PowerShell**:
  ```powershell
  Copy-Item .env.example .env
  ```
- **macOS / Linux**:
  ```bash
  cp .env.example .env
  ```

*(In Google AI Studio, `GEMINI_API_KEY` and any additional secrets can be configured directly via **Settings > Secrets** instead of a `.env` file.)*

| Variable | Purpose | Default |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Google Gemini API key (`@google/genai`) | — |
| `AICREDIT_API_KEY` | AICredits API gateway bearer key | — |
| `AICREDIT_BASE_URL` | AICredits OpenAI-compatible base URL | `https://api.aicredits.in/v1` |
| `OPENAI_API_KEY` | Optional OpenAI-compatible API key | — |
| `OPENAI_BASE_URL` | Optional OpenAI-compatible base URL | `https://api.openai.com/v1` |
| `OLLAMA_BASE_URL` | Local Ollama server URL | `http://localhost:11434` |
| `CHROMA_URL` | Optional external ChromaDB server URL (e.g. `http://localhost:8000`) | *(Built-in local store)* |
| `CHROMA_API_KEY` | Optional Chroma Cloud / authenticated server key | — |
| `CHROMA_TENANT` | Chroma tenant name | `default_tenant` |
| `CHROMA_DATABASE` | Chroma database name | `default_database` |

### 3. Run the Application

Development server (Express backend + Vite middleware on port `3000`):

```powershell
npm run dev
```

Open `http://localhost:3000` in your browser.

Production build & start:

```powershell
npm run build
npm start
```

---

## Using ChromaDB Locally on Windows & Running `example2.py`

Because Chroma's embedded folder engine (`PersistentClient`) is native to Python while this web server runs in Node.js, you have two seamless ways to store Chroma locally and query it from `example2.py`:

### Option A: Built-In Local Store + One-Click `hydrate_chroma.py` (No Background Server Needed)

1. Index your documents (or run the built-in **example2.py Resume & Router Benchmark** / **Multi-Doc Platform Ops** preset) inside IndexLab.
2. Open the **Python Interop** tab.
3. Download **`example2.py`**, **`chroma_store.py`**, **`hydrate_chroma.py`**, **`requirements.txt`**, and **`indexlab_bundle.json`** into the same folder on your Windows machine.
4. Run in Windows PowerShell:

```powershell
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
py hydrate_chroma.py indexlab_bundle.json
$env:COLLECTION_NAME="example2-resume"
py example2.py
```

### Option B: Live Shared Local Chroma Server (`http://localhost:8000`)

1. Start a local ChromaDB server pointing at a folder on disk:
   ```powershell
   chroma run --path .\chroma_db --host localhost --port 8000
   ```
   *(Or via Node: `npx chroma run --path .\chroma_db --host localhost --port 8000`)*
2. In IndexLab's sidebar, click **Connection** under **ChromaDB Storage**, select **ChromaDB HTTP Server**, enter `http://localhost:8000`, and click **Test & Save Chroma Target**.
3. Any file indexed in IndexLab is now written directly to `.\chroma_db`, and `example2.py` can query it live with `$env:CHROMA_URL="http://localhost:8000"` (or directly via `PersistentClient` from the same `.\chroma_db` folder).

> **Tip on Matching Embeddings**: Ensure the embedding model configured when running `example2.py` matches the embedding model used to index the collection in IndexLab (the **Python Interop** tab automatically generates `example2.py` with your active provider and dimensions).

---

## Architecture & API Endpoints

- `GET /api/health` — Server health and OS platform check.
- `GET /api/providers/status` — Lists configured providers, model cost/reasoning tiers, live AICredits/Ollama catalogs, and built-in sample presets.
- `POST /api/providers/resolve` — Resolves optimal chat and embedding models by selected policy (`lowest_cost`, `balanced`, `highest_reasoning`, `local_free`, or `manual`).
- `POST /api/parse` and `POST /api/parse-batch` — Validates and extracts text from single or multi-file uploads (PDF, DOCX, text, Markdown, CSV, JSON, and source code files).
- `POST /api/index/fingerprint` — Computes a shared deterministic `rag-{sha256[:56]}` collection name across a multi-document batch.
- `POST /api/index/build` — Chunks text, builds the Summary Index, embeds chunks + summary nodes, and upserts LlamaIndex-formatted records into ChromaDB or the local store.
- `POST /api/example/seed` — Indexes the built-in `example2.py` resume or 3-document operations reasoning preset.
- `POST /api/chroma/test`, `/api/chroma/collections`, `/api/chroma/collection/records`, `/api/chroma/sync`, `/api/chroma/import`, `DELETE /api/chroma/collection/:name` — Collection management, sync, and JSON hydration.
- `POST /api/rag/route` — Executes `RouterQueryEngine` (`RouteChoice` Tool 1 Summary Index vs. Tool 2 Vector Index) and synthesizes grounded LLM reasoning with citations.
- `POST /api/export/python` — Generates Windows-safe `chroma_store.py`, `example2.py`, `hydrate_chroma.py`, and `requirements.txt`.
