import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import mammoth from 'mammoth';
import multer from 'multer';
import { extractText, getDocumentProxy } from 'unpdf';
import { createServer as createViteServer } from 'vite';
import {
  buildLlamaIndexNodeMetadata,
  type ChromaRuntimeTarget,
  computeChromaFingerprint,
  deleteCollection,
  getCollectionRecords,
  listCollections,
  queryCollection,
  syncLocalToChroma,
  testChromaConnection,
  upsertCollectionRecords,
} from './server/chromaStore';
import {
  embedTexts,
  generateRagReasoningAnswer,
  generateRouteChoice,
  generateSummaryIndex,
  getProvidersStatus,
  resolveSelectionByPolicy,
} from './server/providers';
import { buildPythonInteropBundle } from './server/pythonTemplates';
import { SAMPLE_PRESETS } from './server/sampleData';
import { chunkTextDeterministic, computePca2D, estimateTokens, l2Norm } from './src/lib/chunker';
import type {
  ChunkConfig,
  CriteriaPolicy,
  IndexedDocument,
  ModelSelectionState,
  RecordType,
  RetrievedSourceNode,
  RouteChoice,
  VectorRecord,
} from './src/types/indexing';

const ALLOWED_EXTENSIONS = new Set([
  'pdf',
  'docx',
  'txt',
  'md',
  'markdown',
  'csv',
  'json',
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'py',
  'go',
  'rs',
  'java',
  'c',
  'cpp',
  'h',
  'hpp',
  'cs',
  'rb',
  'php',
  'sql',
  'yaml',
  'yml',
  'toml',
  'xml',
  'html',
  'css',
  'sh',
  'ps1',
  'bat',
  'log',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

function sanitizeCollectionName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
  if (cleaned.length < 3) return 'indexlab-default';
  return cleaned.slice(0, 63);
}

async function extractTextFromUploadedFile(buffer: Buffer, fileName: string): Promise<{
  rawText: string;
  fileType: string;
}> {
  const ext = path.extname(fileName).replace(/^\./, '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file extension ".${ext || 'unknown'}".`);
  }

  if (ext === 'pdf') {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: true });
    const cleaned = (text || '').trim();
    if (!cleaned) {
      throw new Error('The PDF contains no extractable text.');
    }
    return { rawText: cleaned, fileType: 'pdf' };
  }

  if (ext === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    const cleaned = (result.value || '').trim();
    if (!cleaned) {
      throw new Error('The DOCX document contains no extractable text.');
    }
    return { rawText: cleaned, fileType: 'docx' };
  }

  const text = buffer.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (!text) {
    throw new Error('The uploaded file is empty.');
  }
  return { rawText: text, fileType: ext };
}

async function buildAndStoreSingleDocument(params: {
  fileName: string;
  fileType: string;
  fileSize: number;
  rawText: string;
  chunkConfig: ChunkConfig;
  collectionName?: string;
  useFingerprintCollection?: boolean;
  selection: ModelSelectionState;
  overrides?: { aicreditsBaseUrl?: string; ollamaBaseUrl?: string; openaiBaseUrl?: string };
  chromaTarget?: ChromaRuntimeTarget;
}): Promise<IndexedDocument> {
  const docHash = crypto
    .createHash('sha256')
    .update(`${params.fileName}:${params.rawText}`, 'utf8')
    .digest('hex')
    .slice(0, 16);

  const chunks = chunkTextDeterministic(params.rawText, docHash, params.chunkConfig);
  if (chunks.length === 0) {
    throw new Error(`No non-empty chunks produced for "${params.fileName}".`);
  }

  const fingerprint = computeChromaFingerprint({
    embedProvider: params.selection.embedProvider,
    embedModel: params.selection.embedModel,
    dimensions: params.selection.dimensions,
    nodes: chunks.map((c) => ({ id: c.id, text: c.text })),
  });

  const targetCollection = params.useFingerprintCollection
    ? `rag-${fingerprint.slice(0, 56)}`
    : sanitizeCollectionName(params.collectionName || 'indexlab-default');

  const summaryIndex = await generateSummaryIndex({
    provider: params.selection.chatProvider,
    model: params.selection.chatModel,
    fileName: params.fileName,
    chunks: chunks.map((c) => ({ id: c.id, index: c.index, text: c.text })),
    overrides: params.overrides,
  });

  const rawRecords: Array<{
    id: string;
    recordType: RecordType;
    text: string;
    chunkIndex: number;
    startOffset: number;
    endOffset: number;
    tokenEstimate: number;
    sectionTitle?: string;
  }> = chunks.map((c) => ({
    id: c.id,
    recordType: 'chunk',
    text: c.text,
    chunkIndex: c.index,
    startOffset: c.startOffset,
    endOffset: c.endOffset,
    tokenEstimate: c.tokenEstimate,
    sectionTitle: c.sectionHint,
  }));

  rawRecords.push({
    id: `${docHash}-exec-summary`,
    recordType: 'executive_summary',
    text: `${summaryIndex.executiveSummary}\n\nTree Summary:\n${summaryIndex.treeSummary}`,
    chunkIndex: -1,
    startOffset: 0,
    endOffset: params.rawText.length,
    tokenEstimate: estimateTokens(summaryIndex.executiveSummary + summaryIndex.treeSummary),
    sectionTitle: 'Executive Summary',
  });

  summaryIndex.sections.forEach((sec, idx) => {
    rawRecords.push({
      id: `${docHash}-sec-${idx + 1}`,
      recordType: 'summary_section',
      text: `${sec.title}: ${sec.summary}`,
      chunkIndex: -10 - idx,
      startOffset: 0,
      endOffset: 0,
      tokenEstimate: estimateTokens(sec.summary),
      sectionTitle: sec.title,
    });
  });

  const embeddings = await embedTexts({
    provider: params.selection.embedProvider,
    model: params.selection.embedModel,
    texts: rawRecords.map((r) => r.text),
    mode: 'document',
    dimensions: params.selection.dimensions,
    overrides: params.overrides,
  });

  const pca = computePca2D(embeddings);
  const actualDimensions = embeddings[0]?.length ?? params.selection.dimensions;

  const vectorRecords: VectorRecord[] = rawRecords.map((rec, idx) => {
    const embedding = embeddings[idx];
    const metadata = buildLlamaIndexNodeMetadata({
      id: rec.id,
      docId: docHash,
      fileName: params.fileName,
      recordType: rec.recordType,
      text: rec.text,
      chunkIndex: rec.chunkIndex,
      startOffset: rec.startOffset,
      endOffset: rec.endOffset,
      tokenEstimate: rec.tokenEstimate,
      sectionTitle: rec.sectionTitle,
      embedProvider: params.selection.embedProvider,
      embedModel: params.selection.embedModel,
    });

    return {
      id: rec.id,
      docId: docHash,
      fileName: params.fileName,
      recordType: rec.recordType,
      text: rec.text,
      metadata,
      embedding,
      norm: Number(l2Norm(embedding).toFixed(4)),
      coords2D: pca.points[idx] ?? { x: 0, y: 0 },
    };
  });

  const upsertRes = await upsertCollectionRecords({
    collectionName: targetCollection,
    records: vectorRecords,
    embeddingProvider: params.selection.embedProvider,
    embeddingModel: params.selection.embedModel,
    dimensions: actualDimensions,
    fingerprint,
    target: params.chromaTarget,
  });

  return {
    id: `${docHash}-${Date.now()}`,
    docHash,
    collectionName: targetCollection,
    fileName: params.fileName,
    fileType: params.fileType,
    fileSize: params.fileSize,
    createdAt: new Date().toISOString(),
    rawText: params.rawText,
    chunkConfig: params.chunkConfig,
    embeddingProvider: params.selection.embedProvider,
    embeddingModel: params.selection.embedModel,
    dimensions: actualDimensions,
    summaryIndex,
    vectorRecords,
    backendUsed: upsertRes.backendUsed,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, platform: process.platform });
  });

  app.get('/api/providers/status', async (_req: Request, res: Response) => {
    try {
      const providers = await getProvidersStatus();
      const defaultSelection = resolveSelectionByPolicy('balanced', providers);
      res.json({
        providers,
        selection: defaultSelection,
        presets: SAMPLE_PRESETS,
        platform: process.platform,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to inspect providers.' });
    }
  });

  app.post('/api/providers/resolve', async (req: Request, res: Response) => {
    try {
      const { policy, current, overrides } = req.body as {
        policy: CriteriaPolicy;
        current?: Partial<ModelSelectionState>;
        overrides?: { aicreditsBaseUrl?: string; ollamaBaseUrl?: string; openaiBaseUrl?: string };
      };
      const providers = await getProvidersStatus(overrides);
      const selection = resolveSelectionByPolicy(policy || 'balanced', providers, current);
      res.json({ providers, selection });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid provider configuration.' });
    }
  });

  app.post('/api/parse', upload.single('file'), async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No file provided.' });
        return;
      }
      const { rawText, fileType } = await extractTextFromUploadedFile(file.buffer, file.originalname);
      const docHash = crypto
        .createHash('sha256')
        .update(`${file.originalname}:${rawText}`, 'utf8')
        .digest('hex')
        .slice(0, 16);

      res.json({
        fileName: file.originalname,
        fileType,
        fileSize: file.size,
        docHash,
        rawText,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to parse uploaded file.' });
    }
  });

  app.post('/api/parse-batch', upload.array('files', 25), async (req: Request, res: Response) => {
    try {
      const uploadedFiles = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (uploadedFiles.length === 0) {
        res.status(400).json({ error: 'No files provided.' });
        return;
      }

      const files: Array<{
        fileName: string;
        fileType: string;
        fileSize: number;
        docHash: string;
        rawText: string;
      }> = [];
      const errors: Array<{ fileName: string; error: string }> = [];

      for (const file of uploadedFiles) {
        try {
          const { rawText, fileType } = await extractTextFromUploadedFile(
            file.buffer,
            file.originalname,
          );
          const docHash = crypto
            .createHash('sha256')
            .update(`${file.originalname}:${rawText}`, 'utf8')
            .digest('hex')
            .slice(0, 16);

          files.push({
            fileName: file.originalname,
            fileType,
            fileSize: file.size,
            docHash,
            rawText,
          });
        } catch (err) {
          errors.push({
            fileName: file.originalname,
            error: err instanceof Error ? err.message : 'Failed to extract text.',
          });
        }
      }

      if (files.length === 0) {
        res.status(400).json({
          error: errors.map((e) => `${e.fileName}: ${e.error}`).join('; ') || 'No readable files found.',
          errors,
        });
        return;
      }

      res.json({ files, ...(errors.length > 0 ? { errors } : {}) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to parse uploaded files.' });
    }
  });

  app.post('/api/index/fingerprint', (req: Request, res: Response) => {
    try {
      const { files, chunkConfig, selection } = req.body as {
        files: Array<{ fileName: string; rawText: string }>;
        chunkConfig: ChunkConfig;
        selection: ModelSelectionState;
      };
      if (!Array.isArray(files) || files.length === 0) {
        res.status(400).json({ error: 'At least one file is required to compute fingerprint.' });
        return;
      }

      const allNodes: Array<{ id: string; text: string }> = [];
      for (const file of files) {
        if (!file.rawText?.trim() || !file.fileName) continue;
        const docHash = crypto
          .createHash('sha256')
          .update(`${file.fileName}:${file.rawText}`, 'utf8')
          .digest('hex')
          .slice(0, 16);
        const chunks = chunkTextDeterministic(file.rawText, docHash, chunkConfig);
        for (const c of chunks) {
          allNodes.push({ id: c.id, text: c.text });
        }
      }

      if (allNodes.length === 0) {
        res.status(400).json({ error: 'No non-empty chunks produced across provided files.' });
        return;
      }

      const fingerprint = computeChromaFingerprint({
        embedProvider: selection.embedProvider,
        embedModel: selection.embedModel,
        dimensions: selection.dimensions,
        nodes: allNodes,
      });

      res.json({
        fingerprint,
        collectionName: `rag-${fingerprint.slice(0, 56)}`,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to compute collection fingerprint.' });
    }
  });

  app.post('/api/index/build', async (req: Request, res: Response) => {
    req.setTimeout(600_000);
    res.setTimeout(600_000);
    try {
      const body = req.body as {
        fileName: string;
        fileType: string;
        fileSize: number;
        rawText: string;
        chunkConfig: ChunkConfig;
        collectionName?: string;
        useFingerprintCollection?: boolean;
        selection: ModelSelectionState;
        overrides?: { aicreditsBaseUrl?: string; ollamaBaseUrl?: string; openaiBaseUrl?: string };
        chromaTarget?: ChromaRuntimeTarget;
      };

      if (!body.rawText?.trim() || !body.fileName) {
        res.status(400).json({ error: 'fileName and non-empty rawText are required.' });
        return;
      }

      const document = await buildAndStoreSingleDocument(body);
      res.json({ document });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Indexing pipeline failed.' });
    }
  });

  app.post('/api/example/seed', async (req: Request, res: Response) => {
    req.setTimeout(600_000);
    res.setTimeout(600_000);
    try {
      const {
        presetId,
        chunkConfig,
        collectionName,
        useFingerprintCollection,
        selection,
        overrides,
        chromaTarget,
      } = req.body as {
        presetId: string;
        chunkConfig?: ChunkConfig;
        collectionName?: string;
        useFingerprintCollection?: boolean;
        selection: ModelSelectionState;
        overrides?: { aicreditsBaseUrl?: string; ollamaBaseUrl?: string; openaiBaseUrl?: string };
        chromaTarget?: ChromaRuntimeTarget;
      };

      const preset = SAMPLE_PRESETS.find((p) => p.id === presetId) ?? SAMPLE_PRESETS[0];
      const effectiveChunk: ChunkConfig = chunkConfig ?? {
        strategy: 'sentence',
        chunkSize: 1024,
        overlap: 120,
      };
      let targetCol = collectionName?.trim() || preset.collectionHint;

      if (useFingerprintCollection) {
        const allNodes: Array<{ id: string; text: string }> = [];
        for (const file of preset.files) {
          const docHash = crypto
            .createHash('sha256')
            .update(`${file.fileName}:${file.content}`, 'utf8')
            .digest('hex')
            .slice(0, 16);
          const chunks = chunkTextDeterministic(file.content, docHash, effectiveChunk);
          for (const c of chunks) {
            allNodes.push({ id: c.id, text: c.text });
          }
        }
        if (allNodes.length > 0) {
          const fp = computeChromaFingerprint({
            embedProvider: selection.embedProvider,
            embedModel: selection.embedModel,
            dimensions: selection.dimensions,
            nodes: allNodes,
          });
          targetCol = `rag-${fp.slice(0, 56)}`;
        }
      }

      const documents: IndexedDocument[] = [];
      for (const file of preset.files) {
        const doc = await buildAndStoreSingleDocument({
          fileName: file.fileName,
          fileType: file.fileType,
          fileSize: Buffer.byteLength(file.content, 'utf8'),
          rawText: file.content,
          chunkConfig: effectiveChunk,
          collectionName: targetCol,
          useFingerprintCollection: false,
          selection,
          overrides,
          chromaTarget,
        });
        documents.push(doc);
      }

      res.json({
        preset,
        documents,
        collectionName: documents[0]?.collectionName ?? targetCol,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to seed sample documents.' });
    }
  });

  app.post('/api/chroma/test', async (req: Request, res: Response) => {
    try {
      const { target } = req.body as { target?: ChromaRuntimeTarget };
      const status = await testChromaConnection(target);
      res.json({ status });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Chroma connection check failed.' });
    }
  });

  app.post('/api/chroma/collections', async (req: Request, res: Response) => {
    try {
      const { target } = req.body as { target?: ChromaRuntimeTarget };
      const result = await listCollections(target);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list Chroma collections.' });
    }
  });

  app.post('/api/chroma/collection/records', async (req: Request, res: Response) => {
    try {
      const { collectionName, target } = req.body as {
        collectionName: string;
        target?: ChromaRuntimeTarget;
      };
      const result = await getCollectionRecords({ collectionName, target });
      res.json(result);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Collection not found.' });
    }
  });

  app.delete('/api/chroma/collection/:name', async (req: Request, res: Response) => {
    try {
      const { target } = (req.body ?? {}) as { target?: ChromaRuntimeTarget };
      await deleteCollection({ collectionName: String(req.params.name), target });
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete collection.' });
    }
  });

  app.post('/api/chroma/sync', async (req: Request, res: Response) => {
    try {
      const { collectionName, target } = req.body as {
        collectionName: string;
        target: ChromaRuntimeTarget;
      };
      const result = await syncLocalToChroma({ collectionName, target });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Sync to ChromaDB failed.' });
    }
  });

  app.post('/api/chroma/import', async (req: Request, res: Response) => {
    try {
      const { documents, target } = req.body as {
        documents: IndexedDocument[];
        target?: ChromaRuntimeTarget;
      };
      if (!Array.isArray(documents) || documents.length === 0) {
        res.status(400).json({ error: 'No documents provided for import.' });
        return;
      }
      let totalRecords = 0;
      for (const doc of documents) {
        if (!Array.isArray(doc.vectorRecords) || doc.vectorRecords.length === 0) continue;
        const upsertRes = await upsertCollectionRecords({
          collectionName: doc.collectionName || 'indexlab-default',
          records: doc.vectorRecords,
          embeddingProvider: doc.embeddingProvider || 'gemini',
          embeddingModel: doc.embeddingModel || 'gemini-embedding-2',
          dimensions: doc.dimensions || doc.vectorRecords[0].embedding.length || 768,
          target,
        });
        totalRecords += upsertRes.recordCount;
      }
      res.json({ importedDocuments: documents.length, totalRecords });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to import documents into collection.' });
    }
  });

  app.post('/api/rag/route', async (req: Request, res: Response) => {
    const started = Date.now();
    try {
      const {
        query,
        collectionName,
        nResults = 5,
        minScore = 0,
        recordTypeFilter = 'all',
        fileNameFilter = 'all',
        forceTool,
        selection,
        overrides,
        chromaTarget,
      } = req.body as {
        query: string;
        collectionName: string;
        nResults?: number;
        minScore?: number;
        recordTypeFilter?: RecordType | 'all';
        fileNameFilter?: string;
        forceTool?: 'summary_tool' | 'vector_tool';
        selection: ModelSelectionState;
        overrides?: { aicreditsBaseUrl?: string; ollamaBaseUrl?: string; openaiBaseUrl?: string };
        chromaTarget?: ChromaRuntimeTarget;
      };

      if (!query?.trim() || !collectionName) {
        res.status(400).json({ error: 'query and collectionName are required.' });
        return;
      }

      const collectionData = await getCollectionRecords({ collectionName, target: chromaTarget });
      if (collectionData.records.length === 0) {
        res.status(404).json({ error: `Collection "${collectionName}" has no records.` });
        return;
      }

      const docNames = Array.from(new Set(collectionData.records.map((r) => r.fileName))).join(', ');

      const routeChoice: RouteChoice = forceTool
        ? {
            index: forceTool === 'summary_tool' ? 1 : 2,
            toolName: forceTool,
            reason: 'Manual tool override selected in workbench.',
          }
        : await generateRouteChoice({
            provider: selection.chatProvider,
            model: selection.chatModel,
            query,
            collectionDescription: `Documents in collection: ${docNames}`,
            overrides,
          });

      let sourceNodes: RetrievedSourceNode[] = [];
      let queryCoords2D: { x: number; y: number } | undefined;

      if (routeChoice.toolName === 'summary_tool') {
        const summaryRecords = collectionData.records.filter(
          (r) =>
            (r.recordType === 'executive_summary' || r.recordType === 'summary_section') &&
            (fileNameFilter === 'all' || r.fileName === fileNameFilter),
        );
        const fallbackNodes =
          summaryRecords.length > 0 ? summaryRecords : collectionData.records.slice(0, nResults);

        sourceNodes = fallbackNodes.slice(0, Math.max(nResults, 6)).map((r) => ({
          id: r.id,
          fileName: r.fileName,
          recordType: r.recordType,
          text: r.text,
          score: 1,
          distance: 0,
          chunkIndex: r.metadata.chunk_index,
          sectionTitle: r.metadata.section_title,
        }));
      } else {
        const [queryEmbedding] = await embedTexts({
          provider: selection.embedProvider,
          model: selection.embedModel,
          texts: [query],
          mode: 'query',
          dimensions: selection.dimensions,
          overrides,
        });

        const queryRes = await queryCollection({
          collectionName,
          queryEmbedding,
          nResults,
          recordTypeFilter,
          fileNameFilter,
          target: chromaTarget,
        });

        queryCoords2D = queryRes.queryCoords2D;
        sourceNodes = queryRes.hits.filter((h) => h.score >= minScore);
        if (sourceNodes.length === 0 && queryRes.hits.length > 0) {
          sourceNodes = queryRes.hits.slice(0, 2);
        }
      }

      const synthesis = await generateRagReasoningAnswer({
        provider: selection.chatProvider,
        model: selection.chatModel,
        query,
        toolName: routeChoice.toolName,
        contextBlocks: sourceNodes.map((n) => ({
          id: n.id,
          fileName: n.fileName,
          recordType: n.recordType,
          text: n.text,
        })),
        overrides,
      });

      res.json({
        query,
        collectionName,
        routeChoice,
        sourceNodes,
        answer: synthesis.answer,
        reasoningSteps: synthesis.reasoningSteps,
        queryCoords2D,
        chatProvider: selection.chatProvider,
        chatModel: selection.chatModel,
        embedProvider: selection.embedProvider,
        embedModel: selection.embedModel,
        latencyMs: Date.now() - started,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Router query failed.' });
    }
  });

  app.post('/api/export/python', (req: Request, res: Response) => {
    const { collectionName, selection, chromaUrl } = req.body as {
      collectionName: string;
      selection: ModelSelectionState;
      chromaUrl?: string;
    };
    const bundle = buildPythonInteropBundle({
      collectionName: collectionName || 'indexlab-default',
      chatProvider: selection?.chatProvider || 'gemini',
      chatModel: selection?.chatModel || 'gemini-4-hydrogen',
      embedProvider: selection?.embedProvider || 'gemini',
      embedModel: selection?.embedModel || 'gemini-embedding-2',
      dimensions: selection?.dimensions || 768,
      chromaUrl,
    });
    res.json(bundle);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`IndexLab server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start IndexLab server:', err);
  process.exit(1);
});
