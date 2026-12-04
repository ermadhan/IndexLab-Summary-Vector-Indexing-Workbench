export type ProviderId = 'gemini' | 'aicredits' | 'ollama' | 'openai';

export type CriteriaPolicy =
  | 'lowest_cost'
  | 'balanced'
  | 'highest_reasoning'
  | 'local_free'
  | 'manual';

export type ChunkStrategy = 'sentence' | 'fixed' | 'heading_code';

export type RecordType = 'chunk' | 'executive_summary' | 'summary_section';

export interface ChatModelOption {
  id: string;
  provider: ProviderId;
  label: string;
  costTier: 'free' | 'low' | 'medium' | 'high';
  costNote: string;
  speedTier: 'fast' | 'balanced' | 'deep';
  reasoningTier: 'standard' | 'strong' | 'frontier';
  contextWindow: number;
  requiresPaidKey?: boolean;
}

export interface EmbeddingModelOption {
  id: string;
  provider: ProviderId;
  label: string;
  dimensions: number;
  costTier: 'free' | 'low' | 'medium';
  costNote: string;
  queryInstruction?: string;
  textInstruction?: string;
}

export interface ProviderStatusItem {
  id: ProviderId;
  name: string;
  configured: boolean;
  reachable: boolean;
  baseUrl?: string;
  note: string;
  chatModels: ChatModelOption[];
  embeddingModels: EmbeddingModelOption[];
}

export interface ModelSelectionState {
  policy: CriteriaPolicy;
  chatProvider: ProviderId;
  chatModel: string;
  embedProvider: ProviderId;
  embedModel: string;
  dimensions: number;
}

export interface ChunkConfig {
  strategy: ChunkStrategy;
  chunkSize: number;
  overlap: number;
}

export interface DraftFile {
  id: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  rawText: string;
}

export interface BatchParseResponse {
  files: Array<{
    fileName: string;
    fileType: string;
    fileSize: number;
    docHash: string;
    rawText: string;
  }>;
  errors?: Array<{
    fileName: string;
    error: string;
  }>;
}

export interface RawChunkPreview {
  id: string;
  index: number;
  text: string;
  startOffset: number;
  endOffset: number;
  tokenEstimate: number;
  sectionHint?: string;
}

export interface SummarySection {
  id: string;
  title: string;
  summary: string;
  keywords: string[];
  chunkIds: string[];
}

export interface SummaryIndex {
  executiveSummary: string;
  treeSummary: string;
  documentType: string;
  keyThemes: string[];
  sections: SummarySection[];
  generatedAt: string;
  modelUsed: string;
  providerUsed: ProviderId;
}

export interface LlamaIndexNodeMetadata {
  _node_content: string;
  _node_type: 'TextNode';
  document_id: string;
  doc_id: string;
  ref_doc_id: string;
  file_name: string;
  record_type: RecordType;
  chunk_index: number;
  start_char_idx: number;
  end_char_idx: number;
  token_estimate: number;
  section_title?: string;
  embedding_provider: ProviderId;
  embedding_model: string;
}

export interface VectorRecord {
  id: string;
  docId: string;
  fileName: string;
  recordType: RecordType;
  text: string;
  metadata: LlamaIndexNodeMetadata;
  embedding: number[];
  norm: number;
  coords2D: { x: number; y: number };
}

export interface IndexedDocument {
  id: string;
  docHash: string;
  collectionName: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  createdAt: string;
  rawText: string;
  chunkConfig: ChunkConfig;
  embeddingProvider: ProviderId;
  embeddingModel: string;
  dimensions: number;
  summaryIndex: SummaryIndex;
  vectorRecords: VectorRecord[];
  backendUsed: 'chroma' | 'local';
}

export interface ChromaConnectionStatus {
  mode: 'local' | 'chroma-server' | 'chroma-cloud';
  url: string;
  tenant: string;
  database: string;
  hasApiKey: boolean;
  connected: boolean;
  message: string;
}

export interface ChromaCollectionSummary {
  name: string;
  recordCount: number;
  chunkCount: number;
  summaryCount: number;
  documentNames: string[];
  embeddingProvider?: ProviderId;
  embeddingModel?: string;
  dimensions?: number;
  backend: 'chroma' | 'local';
  fingerprint?: string;
}

export interface RouteChoice {
  index: 1 | 2;
  toolName: 'summary_tool' | 'vector_tool';
  reason: string;
}

export interface RetrievedSourceNode {
  id: string;
  fileName: string;
  recordType: RecordType;
  text: string;
  score: number;
  distance: number;
  chunkIndex: number;
  sectionTitle?: string;
}

export interface RouterQueryResponse {
  query: string;
  collectionName: string;
  routeChoice: RouteChoice;
  sourceNodes: RetrievedSourceNode[];
  answer: string;
  reasoningSteps: string[];
  queryCoords2D?: { x: number; y: number };
  chatProvider: ProviderId;
  chatModel: string;
  embedProvider: ProviderId;
  embedModel: string;
  latencyMs: number;
}

export interface SamplePreset {
  id: string;
  title: string;
  subtitle: string;
  collectionHint: string;
  files: Array<{
    fileName: string;
    fileType: string;
    content: string;
  }>;
  suggestedQueries: Array<{
    label: string;
    query: string;
    expectedTool: 'summary_tool' | 'vector_tool';
  }>;
}

export interface PythonExportBundle {
  chromaStorePy: string;
  example2Py: string;
  hydrateChromaPy: string;
  requirementsTxt: string;
  windowsRunCmds: string[];
  collectionName: string;
}
