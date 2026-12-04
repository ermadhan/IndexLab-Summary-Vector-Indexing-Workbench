import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ChromaClient, CloudClient, type Collection, type Metadata, type Where } from 'chromadb';
import { computePca2D, cosineSimilarity, l2Norm } from '../src/lib/chunker';
import type {
  ChromaCollectionSummary,
  ChromaConnectionStatus,
  LlamaIndexNodeMetadata,
  ProviderId,
  RecordType,
  RetrievedSourceNode,
  VectorRecord,
} from '../src/types/indexing';
import { validateSafeHttpUrl } from './providers';

const LOCAL_STORE_DIR = path.resolve(process.cwd(), 'data', 'chroma_local');

export interface LocalCollectionFile {
  name: string;
  metadata: {
    embedding_provider?: ProviderId;
    embedding_model?: string;
    dimensions?: number;
    fingerprint?: string;
    createdAt: string;
  };
  records: VectorRecord[];
}

export interface ChromaRuntimeTarget {
  mode: 'local' | 'chroma-server' | 'chroma-cloud';
  url?: string;
  tenant?: string;
  database?: string;
}

function sanitizeCollectionFileName(collectionName: string): string {
  const safe = collectionName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(LOCAL_STORE_DIR, `${safe}.json`);
  if (!resolved.startsWith(LOCAL_STORE_DIR + path.sep)) {
    throw new Error('Invalid collection name path.');
  }
  return resolved;
}

async function ensureLocalDir(): Promise<void> {
  await fs.mkdir(LOCAL_STORE_DIR, { recursive: true });
}

export function computeChromaFingerprint(params: {
  embedProvider: ProviderId;
  embedModel: string;
  dimensions: number;
  nodes: Array<{ id: string; text: string }>;
}): string {
  const cacheInput = {
    type: params.embedProvider,
    model: params.embedModel,
    dimensions: params.dimensions,
    nodes: params.nodes.map((n) => [n.id, n.text]),
  };
  return crypto.createHash('sha256').update(JSON.stringify(cacheInput), 'utf8').digest('hex');
}

export function buildLlamaIndexNodeMetadata(params: {
  id: string;
  docId: string;
  fileName: string;
  recordType: RecordType;
  text: string;
  chunkIndex: number;
  startOffset: number;
  endOffset: number;
  tokenEstimate: number;
  sectionTitle?: string;
  embedProvider: ProviderId;
  embedModel: string;
}): LlamaIndexNodeMetadata {
  const nodeContent = JSON.stringify({
    id_: params.id,
    embedding: null,
    metadata: {
      file_name: params.fileName,
      record_type: params.recordType,
      chunk_index: params.chunkIndex,
      ...(params.sectionTitle ? { section_title: params.sectionTitle } : {}),
    },
    excluded_embed_metadata_keys: ['record_type', 'embedding_provider', 'embedding_model'],
    excluded_llm_metadata_keys: ['embedding_provider', 'embedding_model'],
    relationships: {
      '1': {
        node_id: params.docId,
        node_type: '4',
        metadata: { file_name: params.fileName },
        hash: params.docId,
        class_name: 'RelatedNodeInfo',
      },
    },
    text: params.text,
    start_char_idx: params.startOffset,
    end_char_idx: params.endOffset,
    text_template: '{metadata_str}\n\n{content}',
    metadata_template: '{key}: {value}',
    metadata_seperator: '\n',
    class_name: 'TextNode',
  });

  return {
    _node_content: nodeContent,
    _node_type: 'TextNode',
    document_id: params.docId,
    doc_id: params.docId,
    ref_doc_id: params.docId,
    file_name: params.fileName,
    record_type: params.recordType,
    chunk_index: params.chunkIndex,
    start_char_idx: params.startOffset,
    end_char_idx: params.endOffset,
    token_estimate: params.tokenEstimate,
    ...(params.sectionTitle ? { section_title: params.sectionTitle } : {}),
    embedding_provider: params.embedProvider,
    embedding_model: params.embedModel,
  };
}

function getClientFromTarget(target?: ChromaRuntimeTarget): {
  client: ChromaClient | null;
  status: ChromaConnectionStatus;
} {
  const envUrl = process.env.CHROMA_URL?.trim();
  const envApiKey = process.env.CHROMA_API_KEY?.trim();
  const envTenant = process.env.CHROMA_TENANT?.trim() || 'default_tenant';
  const envDatabase = process.env.CHROMA_DATABASE?.trim() || 'default_database';

  const effectiveMode =
    target?.mode ?? (envApiKey ? 'chroma-cloud' : envUrl ? 'chroma-server' : 'local');

  if (effectiveMode === 'chroma-cloud') {
    if (!envApiKey) {
      return {
        client: null,
        status: {
          mode: 'chroma-cloud',
          url: 'https://api.trychroma.com',
          tenant: target?.tenant || envTenant,
          database: target?.database || envDatabase,
          hasApiKey: false,
          connected: false,
          message: 'CHROMA_API_KEY not set in server environment (.env). Using local collection store.',
        },
      };
    }
    const client = new CloudClient({
      apiKey: envApiKey,
      tenant: target?.tenant || envTenant,
      database: target?.database || envDatabase,
    });
    return {
      client,
      status: {
        mode: 'chroma-cloud',
        url: 'https://api.trychroma.com',
        tenant: target?.tenant || envTenant,
        database: target?.database || envDatabase,
        hasApiKey: true,
        connected: true,
        message: 'Chroma Cloud client initialized.',
      },
    };
  }

  if (effectiveMode === 'chroma-server') {
    const rawUrl = target?.url?.trim() || envUrl || 'http://localhost:8000';
    const safeUrl = validateSafeHttpUrl(rawUrl, true);
    const parsed = new URL(safeUrl);
    const ssl = parsed.protocol === 'https:';
    const port = parsed.port ? Number(parsed.port) : ssl ? 443 : 8000;
    const headers: Record<string, string> = {};
    if (envApiKey) headers['Authorization'] = `Bearer ${envApiKey}`;

    const client = new ChromaClient({
      host: parsed.hostname,
      port,
      ssl,
      tenant: target?.tenant || envTenant,
      database: target?.database || envDatabase,
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
    });

    return {
      client,
      status: {
        mode: 'chroma-server',
        url: safeUrl,
        tenant: target?.tenant || envTenant,
        database: target?.database || envDatabase,
        hasApiKey: Boolean(envApiKey),
        connected: true,
        message: `Targeting ChromaDB server at ${safeUrl}`,
      },
    };
  }

  return {
    client: null,
    status: {
      mode: 'local',
      url: LOCAL_STORE_DIR,
      tenant: 'local',
      database: 'chroma_local',
      hasApiKey: false,
      connected: true,
      message: 'Built-in cross-platform local collection store active (mirrors LlamaIndex Chroma schema).',
    },
  };
}

export async function testChromaConnection(target?: ChromaRuntimeTarget): Promise<ChromaConnectionStatus> {
  const { client, status } = getClientFromTarget(target);
  if (!client) return status;
  try {
    await client.heartbeat();
    return {
      ...status,
      connected: true,
      message: `Connected to ChromaDB (${status.url})`,
    };
  } catch (err) {
    return {
      ...status,
      connected: false,
      message: `ChromaDB unreachable at ${status.url}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

async function readLocalCollection(name: string): Promise<LocalCollectionFile | null> {
  try {
    const filePath = sanitizeCollectionFileName(name);
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as LocalCollectionFile;
  } catch {
    return null;
  }
}

async function writeLocalCollection(col: LocalCollectionFile): Promise<void> {
  await ensureLocalDir();
  const filePath = sanitizeCollectionFileName(col.name);
  await fs.writeFile(filePath, JSON.stringify(col, null, 2), 'utf8');
}

function summarizeLocalCollection(col: LocalCollectionFile): ChromaCollectionSummary {
  const docSet = new Set<string>();
  let chunkCount = 0;
  let summaryCount = 0;
  for (const r of col.records) {
    if (r.fileName) docSet.add(r.fileName);
    if (r.recordType === 'chunk') chunkCount += 1;
    else summaryCount += 1;
  }
  return {
    name: col.name,
    recordCount: col.records.length,
    chunkCount,
    summaryCount,
    documentNames: Array.from(docSet),
    embeddingProvider: col.metadata.embedding_provider,
    embeddingModel: col.metadata.embedding_model,
    dimensions: col.metadata.dimensions,
    backend: 'local',
    fingerprint: col.metadata.fingerprint,
  };
}

async function summarizeRemoteCollection(col: Collection): Promise<ChromaCollectionSummary> {
  const got = await col.get({ include: ['metadatas'] });
  const metas = got.metadatas ?? [];
  const docSet = new Set<string>();
  let chunkCount = 0;
  let summaryCount = 0;
  let embeddingProvider: ProviderId | undefined;
  let embeddingModel: string | undefined;

  for (const m of metas) {
    if (!m) continue;
    if (typeof m.file_name === 'string') docSet.add(m.file_name);
    if (m.record_type === 'chunk') chunkCount += 1;
    else summaryCount += 1;
    if (!embeddingProvider && typeof m.embedding_provider === 'string') {
      embeddingProvider = m.embedding_provider as ProviderId;
    }
    if (!embeddingModel && typeof m.embedding_model === 'string') {
      embeddingModel = m.embedding_model;
    }
  }

  return {
    name: col.name,
    recordCount: got.ids.length,
    chunkCount,
    summaryCount,
    documentNames: Array.from(docSet),
    embeddingProvider: embeddingProvider ?? (col.metadata?.embedding_provider as ProviderId | undefined),
    embeddingModel: embeddingModel ?? (col.metadata?.embedding_model as string | undefined),
    dimensions: typeof col.metadata?.dimensions === 'number' ? col.metadata.dimensions : undefined,
    backend: 'chroma',
    fingerprint: typeof col.metadata?.fingerprint === 'string' ? col.metadata.fingerprint : undefined,
  };
}

export async function listCollections(target?: ChromaRuntimeTarget): Promise<{
  collections: ChromaCollectionSummary[];
  status: ChromaConnectionStatus;
}> {
  const status = await testChromaConnection(target);
  if (status.mode !== 'local' && status.connected) {
    const { client } = getClientFromTarget(target);
    if (client) {
      const cols = await client.listCollections();
      const summaries = await Promise.all(cols.map(summarizeRemoteCollection));
      return { collections: summaries, status };
    }
  }

  await ensureLocalDir();
  const entries = await fs.readdir(LOCAL_STORE_DIR, { withFileTypes: true });
  const collections: ChromaCollectionSummary[] = [];
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.json')) {
      try {
        const raw = await fs.readFile(path.join(LOCAL_STORE_DIR, entry.name), 'utf8');
        collections.push(summarizeLocalCollection(JSON.parse(raw) as LocalCollectionFile));
      } catch {
        // skip unreadable file
      }
    }
  }
  collections.sort((a, b) => a.name.localeCompare(b.name));
  return { collections, status };
}

export async function upsertCollectionRecords(params: {
  collectionName: string;
  records: VectorRecord[];
  embeddingProvider: ProviderId;
  embeddingModel: string;
  dimensions: number;
  fingerprint?: string;
  target?: ChromaRuntimeTarget;
}): Promise<{ backendUsed: 'chroma' | 'local'; recordCount: number }> {
  const status = await testChromaConnection(params.target);

  if (status.mode !== 'local' && status.connected) {
    const { client } = getClientFromTarget(params.target);
    if (client) {
      const col = await client.getOrCreateCollection({
        name: params.collectionName,
        embeddingFunction: null,
        metadata: {
          embedding_provider: params.embeddingProvider,
          embedding_model: params.embeddingModel,
          dimensions: params.dimensions,
          ...(params.fingerprint ? { fingerprint: params.fingerprint } : {}),
        },
      });
      await col.upsert({
        ids: params.records.map((r) => r.id),
        embeddings: params.records.map((r) => r.embedding),
        documents: params.records.map((r) => r.text),
        metadatas: params.records.map((r) => r.metadata as unknown as Metadata),
      });
      const count = await col.count();
      return { backendUsed: 'chroma', recordCount: count };
    }
  }

  const existing = (await readLocalCollection(params.collectionName)) ?? {
    name: params.collectionName,
    metadata: {
      embedding_provider: params.embeddingProvider,
      embedding_model: params.embeddingModel,
      dimensions: params.dimensions,
      fingerprint: params.fingerprint,
      createdAt: new Date().toISOString(),
    },
    records: [],
  };

  const recordMap = new Map<string, VectorRecord>();
  for (const rec of existing.records) recordMap.set(rec.id, rec);
  for (const rec of params.records) recordMap.set(rec.id, rec);

  const mergedRecords = Array.from(recordMap.values());
  const pca = computePca2D(mergedRecords.map((r) => r.embedding));
  const withCoords = mergedRecords.map((r, i) => ({
    ...r,
    coords2D: pca.points[i] ?? r.coords2D,
  }));

  existing.records = withCoords;
  existing.metadata = {
    ...existing.metadata,
    embedding_provider: params.embeddingProvider,
    embedding_model: params.embeddingModel,
    dimensions: params.dimensions,
    fingerprint: params.fingerprint ?? existing.metadata.fingerprint,
  };
  await writeLocalCollection(existing);
  return { backendUsed: 'local', recordCount: withCoords.length };
}

export async function getCollectionRecords(params: {
  collectionName: string;
  target?: ChromaRuntimeTarget;
}): Promise<{ records: VectorRecord[]; backendUsed: 'chroma' | 'local'; metadata?: Record<string, unknown> }> {
  const status = await testChromaConnection(params.target);

  if (status.mode !== 'local' && status.connected) {
    const { client } = getClientFromTarget(params.target);
    if (client) {
      const col = await client.getCollection({ name: params.collectionName });
      const got = await col.get({ include: ['documents', 'metadatas', 'embeddings'] });
      const embeddings = got.embeddings ?? [];
      const pca = computePca2D(embeddings.filter((e): e is number[] => Array.isArray(e)));
      const records: VectorRecord[] = got.ids.map((id, idx) => {
        const meta = (got.metadatas?.[idx] ?? {}) as unknown as LlamaIndexNodeMetadata;
        const vec = embeddings[idx] ?? [];
        return {
          id,
          docId: String(meta.document_id ?? id),
          fileName: String(meta.file_name ?? 'unknown'),
          recordType: (meta.record_type as RecordType) ?? 'chunk',
          text: got.documents?.[idx] ?? '',
          metadata: meta,
          embedding: vec,
          norm: Number(l2Norm(vec).toFixed(4)),
          coords2D: pca.points[idx] ?? { x: 0, y: 0 },
        };
      });
      return { records, backendUsed: 'chroma', metadata: col.metadata };
    }
  }

  const local = await readLocalCollection(params.collectionName);
  if (!local) {
    return { records: [], backendUsed: 'local' };
  }
  return { records: local.records, backendUsed: 'local', metadata: local.metadata };
}

export async function queryCollection(params: {
  collectionName: string;
  queryEmbedding: number[];
  nResults: number;
  recordTypeFilter?: RecordType | 'all';
  fileNameFilter?: string;
  target?: ChromaRuntimeTarget;
}): Promise<{
  hits: RetrievedSourceNode[];
  queryCoords2D?: { x: number; y: number };
  backendUsed: 'chroma' | 'local';
}> {
  const status = await testChromaConnection(params.target);

  const buildWhere = (): Where | undefined => {
    const clauses: Where[] = [];
    if (params.recordTypeFilter && params.recordTypeFilter !== 'all') {
      clauses.push({ record_type: params.recordTypeFilter });
    }
    if (params.fileNameFilter && params.fileNameFilter !== 'all') {
      clauses.push({ file_name: params.fileNameFilter });
    }
    if (clauses.length === 0) return undefined;
    if (clauses.length === 1) return clauses[0];
    return { $and: clauses };
  };

  if (status.mode !== 'local' && status.connected) {
    const { client } = getClientFromTarget(params.target);
    if (client) {
      const col = await client.getCollection({ name: params.collectionName });
      const where = buildWhere();
      const res = await col.query({
        queryEmbeddings: [params.queryEmbedding],
        nResults: params.nResults,
        ...(where ? { where } : {}),
        include: ['documents', 'metadatas', 'distances'],
      });
      const ids = res.ids[0] ?? [];
      const docs = res.documents[0] ?? [];
      const metas = res.metadatas[0] ?? [];
      const distances = res.distances[0] ?? [];

      const hits: RetrievedSourceNode[] = ids.map((id, idx) => {
        const meta = (metas[idx] ?? {}) as Record<string, unknown>;
        const dist = typeof distances[idx] === 'number' ? distances[idx] : 0;
        const score = Math.max(0, Number((1 - dist / 2).toFixed(4)));
        return {
          id,
          fileName: String(meta.file_name ?? 'unknown'),
          recordType: (meta.record_type as RecordType) ?? 'chunk',
          text: docs[idx] ?? '',
          score,
          distance: Number(dist.toFixed(4)),
          chunkIndex: Number(meta.chunk_index ?? 0),
          sectionTitle: typeof meta.section_title === 'string' ? meta.section_title : undefined,
        };
      });
      return { hits, backendUsed: 'chroma' };
    }
  }

  const local = await readLocalCollection(params.collectionName);
  if (!local) {
    return { hits: [], backendUsed: 'local' };
  }

  const filtered = local.records.filter((r) => {
    if (params.recordTypeFilter && params.recordTypeFilter !== 'all' && r.recordType !== params.recordTypeFilter) {
      return false;
    }
    if (params.fileNameFilter && params.fileNameFilter !== 'all' && r.fileName !== params.fileNameFilter) {
      return false;
    }
    return true;
  });

  const scored = filtered
    .map((r) => {
      const sim = cosineSimilarity(params.queryEmbedding, r.embedding);
      return {
        record: r,
        score: Number(sim.toFixed(4)),
        distance: Number((1 - sim).toFixed(4)),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, params.nResults);

  const pca = computePca2D(
    local.records.map((r) => r.embedding),
    params.queryEmbedding,
  );

  const hits: RetrievedSourceNode[] = scored.map((item) => ({
    id: item.record.id,
    fileName: item.record.fileName,
    recordType: item.record.recordType,
    text: item.record.text,
    score: item.score,
    distance: item.distance,
    chunkIndex: item.record.metadata.chunk_index,
    sectionTitle: item.record.metadata.section_title,
  }));

  return { hits, queryCoords2D: pca.queryPoint, backendUsed: 'local' };
}

export async function deleteCollection(params: {
  collectionName: string;
  target?: ChromaRuntimeTarget;
}): Promise<void> {
  const status = await testChromaConnection(params.target);
  if (status.mode !== 'local' && status.connected) {
    const { client } = getClientFromTarget(params.target);
    if (client) {
      await client.deleteCollection({ name: params.collectionName });
      return;
    }
  }
  const filePath = sanitizeCollectionFileName(params.collectionName);
  await fs.rm(filePath, { force: true });
}

export async function syncLocalToChroma(params: {
  collectionName: string;
  target: ChromaRuntimeTarget;
}): Promise<{ syncedCount: number }> {
  const local = await readLocalCollection(params.collectionName);
  if (!local || local.records.length === 0) {
    throw new Error(`Local collection "${params.collectionName}" has no records to sync.`);
  }
  const status = await testChromaConnection(params.target);
  if (status.mode === 'local' || !status.connected) {
    throw new Error(status.message || 'Target ChromaDB server is not connected.');
  }
  const { client } = getClientFromTarget(params.target);
  if (!client) {
    throw new Error('Could not initialize ChromaDB client.');
  }
  const col = await client.getOrCreateCollection({
    name: params.collectionName,
    embeddingFunction: null,
    metadata: {
      embedding_provider: local.metadata.embedding_provider ?? 'gemini',
      embedding_model: local.metadata.embedding_model ?? 'gemini-embedding-2',
      dimensions: local.metadata.dimensions ?? 768,
      ...(local.metadata.fingerprint ? { fingerprint: local.metadata.fingerprint } : {}),
    },
  });
  await col.upsert({
    ids: local.records.map((r) => r.id),
    embeddings: local.records.map((r) => r.embedding),
    documents: local.records.map((r) => r.text),
    metadatas: local.records.map((r) => r.metadata as unknown as Metadata),
  });
  return { syncedCount: local.records.length };
}
