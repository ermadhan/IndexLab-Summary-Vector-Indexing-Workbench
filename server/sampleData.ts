import type { SamplePreset } from '../src/types/indexing';

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'example2-resume',
    title: 'example2.py Resume & Router Benchmark',
    subtitle:
      'Mirrors example2.py: indexes candidate profile data into ChromaDB and tests RouterQueryEngine routing between Summary Tool and Vector Tool.',
    collectionHint: 'example2-resume',
    files: [
      {
        fileName: 'MadhanmohanS_Resume.md',
        fileType: 'md',
        content: `# Madhanmohan S — Principal Solutions & AI Platform Architect

Location: Bengaluru, India
Email: madhanmohan.s@example.com
Experience: 12+ years building cloud-native microservices, event-driven data platforms, and enterprise Retrieval-Augmented Generation (RAG) systems.

## Professional Summary
Seasoned engineering leader and hands-on architect specializing in distributed backend platforms, LLM orchestration, vector search pipelines with ChromaDB and LlamaIndex, and cost-optimized multi-model routing across Google Gemini, OpenAI, and local Ollama deployments. Known for turning complex enterprise document silos into auditable, low-latency AI reasoning systems.

## Education Qualification
- Master of Technology (M.Tech) in Computer Science & Engineering, National Institute of Technology (NIT) Tiruchirappalli — First Class with Distinction (2013).
- Bachelor of Engineering (B.E.) in Information Technology, Anna University, Chennai — First Class (2011).

## Work Experience (Latest First)

### Principal AI & Platform Architect — Meridian Cloud Systems (Jan 2023 – Present)
- Leading the Enterprise Knowledge Intelligence platform serving 18,000+ internal engineers across hybrid cloud environments.
- Designed a dual SummaryIndex + ChromaDB VectorStoreIndex routing layer using LlamaIndex RouterQueryEngine, cutting average retrieval hallucinations by 41% and reducing inference spend by 34% via tiered model selection.
- Standardized Windows and Linux developer onboarding pipelines with reproducible vector collection fingerprinting.

### Senior Staff Software Engineer — FinEdge Analytics Pvt Ltd (Jun 2019 – Dec 2022)
- Architected real-time document ingestion pipelines processing 2.4M PDFs and regulatory filings monthly.
- Implemented semantic chunking, hybrid BM25 + dense vector retrieval, and automated compliance audit trails.

### Lead Systems Engineer — Verve Data Networks (Jul 2014 – May 2019)
- Built high-throughput Kafka and PostgreSQL telemetry backends handling 120k events/sec at 99.98% uptime.

## Core Technical Competencies
- Vector Databases & RAG: ChromaDB, LlamaIndex (SummaryIndex, VectorStoreIndex, RouterQueryEngine), pgvector, Qdrant.
- LLM & Embedding Providers: Google Gemini (gemini-4-hydrogen, gemini-embedding-2), AICredits Gateway, Ollama (qwen2.5:3b, nomic-embed-text), OpenAI.
- Systems & Languages: Python, TypeScript, Node.js, Go, FastAPI, Express, Docker, Kubernetes.
`,
      },
    ],
    suggestedQueries: [
      {
        label: 'Summary of document (Summary Tool)',
        query: 'What is the summary of the document?',
        expectedTool: 'summary_tool',
      },
      {
        label: 'Education qualification (Vector Tool)',
        query: 'What is the education qualification of MadhanmohanS?',
        expectedTool: 'vector_tool',
      },
      {
        label: 'Latest company (Vector Tool)',
        query: 'Which company does MadhanmohanS work at the latest?',
        expectedTool: 'vector_tool',
      },
      {
        label: 'Overall profile review (Summary Tool)',
        query: 'How is the MadhanmohanS profile?',
        expectedTool: 'summary_tool',
      },
    ],
  },
  {
    id: 'multi-doc-ops',
    title: 'Multi-Doc Platform Ops & LLM Reasoning',
    subtitle:
      'Indexes 3 cross-referenced engineering documents into one Chroma collection so the LLM can reason across architecture specs, postmortems, and runbooks.',
    collectionHint: 'demo-platform-ops',
    files: [
      {
        fileName: 'api_gateway_architecture.md',
        fileType: 'md',
        content: `# API Gateway & Vector Proxy Architecture Spec

## Overview
The edge API Gateway terminates TLS and forwards inference requests to the Model Router service. All vector search calls pass through a connection pool capped at 64 concurrent sockets per worker node, with a default request timeout of 12,000 ms.

## ChromaDB & Embedding Pipeline
Chunk embeddings are generated using 768-dimensional normalized vectors. During peak ingestion, batch size is fixed at 32 chunks per RPC call. Because HNSW index writes acquire a collection-level write lock in single-node Chroma deployments, large synchronous upserts (>500 chunks) must be queued through the background worker rather than the synchronous HTTP request path.

## Circuit Breaker Policy
When p99 gateway latency exceeds 4,500 ms for 3 consecutive 30-second windows, the circuit breaker trips into degraded mode, routing queries to cached SummaryIndex abstracts and lightweight fast-tier models until p99 stabilizes below 1,800 ms.
`,
      },
      {
        fileName: 'latency_incident_postmortem.md',
        fileType: 'md',
        content: `# Incident Postmortem: INC-2026-041 (p99 Latency Spike)

## Impact Summary
Between 14:12 UTC and 14:48 UTC, enterprise RAG query p99 latency surged from 620 ms to 11,400 ms, triggering 18% HTTP 504 timeouts across the customer workbench.

## Root Cause Analysis
1. A bulk onboarding job uploaded 14 multi-hundred-page PDF manuals simultaneously through the synchronous /api/index/build endpoint, generating 1,840 chunks in a single request burst.
2. Synchronous Chroma HNSW write locks held the single-node vector store busy while incoming RAG queries queued behind the 64-socket gateway pool.
3. The circuit breaker did not trip early enough because health checks only probed static /healthz instead of active Chroma query latency.

## Action Items
- Enforce max 128 chunks per synchronous HTTP upsert; offload larger batches to async queue workers.
- Update /healthz readiness probe to track Chroma query round-trip latency under 500 ms.
`,
      },
      {
        fileName: 'deployment_runbook.md',
        fileType: 'md',
        content: `# On-Call Deployment & Mitigation Runbook

## Pre-Deploy Verification
1. Confirm ChromaDB collection dimensions match the configured embedding model before promoting traffic.
2. Verify active worker queue depth is zero and gateway socket pool utilization is below 40%.
3. Check Model Router fallback policy is enabled so failed primary provider calls fall back to the configured secondary tier.

## Emergency Mitigation During Latency Spikes
- Step 1: Pause bulk document ingestion jobs immediately via the Ingestion Throttle flag.
- Step 2: Switch Model Router criteria to "Lowest Cost / Fast" so queries bypass heavy multi-pass synthesis.
- Step 3: Route broad overview queries exclusively to SummaryIndex nodes (` + '`record_type="executive_summary"`' + `) to avoid full HNSW scans until p99 returns below 1,500 ms.
`,
      },
    ],
    suggestedQueries: [
      {
        label: 'Cross-doc root cause & mitigation',
        query:
          'Which architectural bottleneck caused the p99 spike in INC-2026-041, and which runbook steps mitigate it?',
        expectedTool: 'vector_tool',
      },
      {
        label: 'Overall corpus summary',
        query: 'Summarize all platform architecture, incident, and runbook documents.',
        expectedTool: 'summary_tool',
      },
      {
        label: 'Circuit breaker & thresholds',
        query: 'What exact p99 latency threshold triggers the gateway circuit breaker?',
        expectedTool: 'vector_tool',
      },
    ],
  },
];
