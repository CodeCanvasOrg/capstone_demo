# Project Demo

## Getting Started

One command sets up and runs everything for local development (Linux, macOS, WSL):

```bash
./bin/run.sh
```

It is idempotent, so you can re-run it any time. It will:

1. Check prerequisites: Bun and uv (installed if missing), Docker with Compose v2 (never auto-installed), curl, Node >= 24.
2. Install dependencies with `bun install --frozen-lockfile`.
3. Create `.env` from `.env.example` if missing, generate `APP_KEY`, and fill empty local values (existing values are never overwritten). Set a real `OPENROUTER_API_KEY` yourself for AI features.
4. Start the Docker services (Postgres+pgvector :55433, Redis :6380, Mailpit :1025/:8025, S3Mock :9090) and wait until they are healthy.
5. Set up the Python PDF worker (`bun run python:setup`) and Playwright Chromium.
6. Run migrations (`node ace migration:run`).
7. Start the web dev server and the queue worker with prefixed output. Ctrl+C stops both.

Then open http://localhost:3333 (or the `PORT` in `.env`); Mailpit UI is at http://localhost:8025.

| Flag | Effect |
| --- | --- |
| `--help` | Show usage |
| `--seed` | Also run seeding after migrations (`portfolio:template:seed`) |
| `--no-docker` | Do not manage Docker; use externally provided services |
| `--no-worker` | Start only the web dev server |
| `--skip-install` | Skip `bun install`, Python setup and Playwright install |
| `--check` | Only run preflight and service health checks, then report |
| `--down` | `docker compose down` (keeps data) |
| `--reset` | `docker compose down -v` after a y/N confirmation (deletes local data) |

`./bin/run-dev.sh` still works and simply calls `bin/run.sh`.

## Projected Scope

- Basic auth behaviour
- AI/RAG Pipeline
- Export document to PDF (final export is PDF only; see [release scope](docs/release-scope.md) and [decision register](docs/decision-register.md))

## Dependencies

### Core

- Adonis
- TypeScript
- React
- PostgreSQL (Supabase)
- pgvector
- Zod

## Authentication

- Adonis Auth
- bcrypt — password hashing

### AI / RAG

- LangChain
- LangGraph
- @langchain/openai
- @langchain/textsplitters

### Rich Text Editor

- @tiptap/react
- @tiptap/pm
- @tiptap/starter-kit
- @tiptap/extension-placeholder
- @tiptap/extension-link
- @tiptap/extension-underline

### Document Processing

- PyMuPDF 2.0 (Python worker, see "PDF extraction worker" below)
- pdf-parse (fallback until the PyMuPDF rollout is signed off)
- mammoth
- unified
- remark-parse
- remark-rehype

### OCR

- tesseract.js (To confirm)

### File Storage

- S3-compatible object storage (local Adobe S3Mock via `docker compose up -d`, port 9090)

### PDF Export

- playwright

### UI

- Tailwind CSS
- shadcn/ui

## PDF extraction worker

PDFs are extracted and chunked by PyMuPDF in a pool of long-lived Python processes started by the
queue worker (no separate service). The environment is created once from `python/pdf_worker/uv.lock`
and reused; nothing is installed when a PDF is processed.

```bash
bun run python:setup        # once per checkout (needs uv); re-running is a no-op
node ace verify:pdf-worker  # starts a worker and prints Python / PyMuPDF versions
bun run python:test         # worker tests
```

`PDF_EXTRACTOR=pymupdf|pdf-parse` selects the extractor (default: `pymupdf`, or `pdf-parse` in
production until the rollout is signed off). `PDF_WORKER_POOL_SIZE`, `PDF_WORKER_TIMEOUT_MS`,
`PDF_WORKER_MAX_REQUESTS` and `PDF_WORKER_THREADS` tune the pool. Design:
`docs/pymupdf-contextual-chunking-architecture.md`.

## Contextual chunking

Every chunk stores a `context` that situates it in its document. The structural context
(`Title › Section › Subsection — page N`) is always written and costs nothing. Set
`CONTEXTUALIZER=ollama` (with `CONTEXTUALIZER_MODEL`, a local chat model) or
`CONTEXTUALIZER=openrouter` to also have an LLM add one or two sentences per chunk; the
document text is sent once per batch of 8 chunks as a shared prefix. Generated sentences that
are too long or contain figures absent from the document fall back to the structural context.

Context is embedded and full-text indexed together with the chunk (`chunks.content_tsv`) but is
never shown as evidence or cited: generation receives the source text with its section label.
Changing the contextualizer, like changing the embedding model or `RAG_PIPELINE_VERSION`,
marks existing sources for re-preparation.

## RAG processing

The web process stores uploads and schedules durable indexing and generation jobs in Redis. Start
the queue worker alongside the web server with `bun run queue:work`. Set `QUEUE_DRIVER=redis` and
configure `REDIS_HOST`, `REDIS_PORT`, and `REDIS_PASSWORD` in the environment. `QUEUE_DRIVER=sync`
is available for local commands that should not connect to Redis.

Apply the new migrations after confirming the PostgreSQL `vector` extension is available on the
database. The migrations create it when the database role has permission.

Embeddings are configured in `config/embeddings.ts`. By default they come from OpenRouter using
`perplexity/pplx-embed-v1-4b` (`OPENROUTER_EMBEDDING_MODEL`) at 1024 dimensions. To use a local
[Ollama](https://ollama.com) server instead (`ollama pull embeddinggemma-2:740m`), set
`EMBEDDING_PROVIDER=ollama`, `EMBEDDING_BASE_URL=http://127.0.0.1:11434/v1`,
`EMBEDDING_MODEL=embeddinggemma-2:740m` and `RAG_EMBEDDING_DIMENSIONS=768`. Embeddings of each width get their own HNSW index (768 and 1024 are
indexed); after changing the model or dimensions, retry source preparation so files are re-embedded.
