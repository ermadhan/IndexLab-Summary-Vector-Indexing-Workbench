import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Network, Search } from 'lucide-react';
import { computeSimilarityMatrix, cosineSimilarity } from '../lib/chunker';
import type { RecordType, RouterQueryResponse, VectorRecord } from '../types/indexing';

interface VectorSimilarityTabProps {
  collectionName: string;
  records: VectorRecord[];
  selectedNodeId: string | null;
  lastQueryResult: RouterQueryResponse | null;
  onSelectNode: (id: string | null) => void;
  onGoToUpload: () => void;
}

const DOC_COLORS = [
  '#2563EB', // blue
  '#0F766E', // teal
  '#D97706', // amber
  '#7C3AED', // violet
  '#DC2626', // red
  '#0284C7', // sky
];

export const VectorSimilarityTab: React.FC<VectorSimilarityTabProps> = ({
  collectionName,
  records,
  selectedNodeId,
  lastQueryResult,
  onSelectNode,
  onGoToUpload,
}) => {
  const [searchText, setSearchText] = useState('');
  const [typeFilter, setTypeFilter] = useState<RecordType | 'all'>('all');
  const [fileFilter, setFileFilter] = useState<string>('all');
  const [edgeThreshold, setEdgeThreshold] = useState(0.76);
  const [showEdges, setShowEdges] = useState(true);
  const [showRawNodeContent, setShowRawNodeContent] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedNodeId && records.length > 0) {
      onSelectNode(records[0].id);
    }
  }, [records, selectedNodeId, onSelectNode]);

  useEffect(() => {
    setFileFilter('all');
  }, [collectionName]);

  const docNames = useMemo(
    () => Array.from(new Set(records.map((r) => r.fileName))),
    [records],
  );

  const docColorMap = useMemo(() => {
    const map = new Map<string, string>();
    docNames.forEach((name, idx) => {
      map.set(name, DOC_COLORS[idx % DOC_COLORS.length]);
    });
    return map;
  }, [docNames]);

  const similarityMatrix = useMemo(() => {
    let subset: VectorRecord[];
    if (records.length <= 24) {
      subset = records;
    } else if (docNames.length > 1) {
      const perDoc = Math.max(2, Math.floor(24 / docNames.length));
      subset = [];
      for (const name of docNames) {
        subset.push(...records.filter((r) => r.fileName === name).slice(0, perDoc));
      }
      subset = subset.slice(0, 24);
    } else {
      subset = records.slice(0, 24);
    }
    return {
      subset,
      matrix: computeSimilarityMatrix(subset),
    };
  }, [records, docNames]);

  const edges = useMemo(() => {
    if (!showEdges || records.length < 2) return [];
    const subset = records.slice(0, 48);
    const out: Array<{ a: VectorRecord; b: VectorRecord; sim: number }> = [];
    for (let i = 0; i < subset.length; i++) {
      for (let j = i + 1; j < subset.length; j++) {
        const sim = cosineSimilarity(subset[i].embedding, subset[j].embedding);
        if (sim >= edgeThreshold) {
          out.push({ a: subset[i], b: subset[j], sim });
        }
      }
    }
    return out.sort((x, y) => y.sim - x.sim).slice(0, 80);
  }, [records, edgeThreshold, showEdges]);

  const filteredRecords = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return records.filter((r) => {
      if (typeFilter !== 'all' && r.recordType !== typeFilter) return false;
      if (fileFilter !== 'all' && r.fileName !== fileFilter) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.fileName.toLowerCase().includes(q) ||
        r.text.toLowerCase().includes(q)
      );
    });
  }, [records, searchText, typeFilter, fileFilter]);

  const activeRecord = useMemo(
    () => records.find((r) => r.id === selectedNodeId) ?? records[0] ?? null,
    [records, selectedNodeId],
  );

  const nearestNeighbors = useMemo(() => {
    if (!activeRecord) return [];
    return records
      .filter((r) => r.id !== activeRecord.id)
      .map((r) => ({
        record: r,
        score: cosineSimilarity(activeRecord.embedding, r.embedding),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
  }, [activeRecord, records]);

  if (records.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <Network className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">
          No Vectors in Collection "{collectionName}"
        </h2>
        <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
          Index a file or load a sample preset to explore the 2D embedding projection, similarity matrix, and LlamaIndex Chroma records.
        </p>
        <button
          type="button"
          onClick={onGoToUpload}
          className="mt-4 inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          Go to Upload &amp; Tune
        </button>
      </div>
    );
  }

  const toSvgX = (x: number) => 220 + x * 170;
  const toSvgY = (y: number) => 150 - y * 115;
  const hoveredRecord = records.find((r) => r.id === hoveredNodeId) ?? null;

  return (
    <div className="space-y-6">
      {/* Top Row: 2D PCA Projection + Similarity Heatmap */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* 2D PCA Embedding Scatter & Similarity Graph */}
        <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                2D Vector Projection &amp; Similarity Graph
              </h2>
              <p className="text-xs text-slate-500">
                PCA projection of {records.length} Chroma records · Circles = chunks, Diamonds = summaries
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showEdges}
                  onChange={(e) => setShowEdges(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                Edges
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-mono tabular-nums">
                  cos ≥ {edgeThreshold.toFixed(2)}
                </span>
                <input
                  type="range"
                  min={0.5}
                  max={0.95}
                  step={0.02}
                  value={edgeThreshold}
                  onChange={(e) => setEdgeThreshold(Number(e.target.value))}
                  className="w-20 accent-blue-600"
                />
              </div>
            </div>
          </div>

          <div className="relative rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex-1 min-h-[300px]">
            <svg viewBox="0 0 440 300" className="w-full h-full block select-none">
              {/* Hairline Axes */}
              <line x1="220" y1="12" x2="220" y2="288" stroke="#E2E8F0" strokeWidth="1" />
              <line x1="16" y1="150" x2="424" y2="150" stroke="#E2E8F0" strokeWidth="1" />

              {/* Similarity Edges */}
              {edges.map((edge, idx) => (
                <line
                  key={`${edge.a.id}-${edge.b.id}-${idx}`}
                  x1={toSvgX(edge.a.coords2D.x)}
                  y1={toSvgY(edge.a.coords2D.y)}
                  x2={toSvgX(edge.b.coords2D.x)}
                  y2={toSvgY(edge.b.coords2D.y)}
                  stroke="#94A3B8"
                  strokeOpacity={Math.min(0.65, (edge.sim - edgeThreshold + 0.15) * 1.4)}
                  strokeWidth={edge.sim > 0.88 ? 1.75 : 1}
                />
              ))}

              {/* Live Query Overlay & Dashed Links */}
              {lastQueryResult?.queryCoords2D && (
                <>
                  {lastQueryResult.sourceNodes.slice(0, 5).map((hit) => {
                    const targetRec = records.find((r) => r.id === hit.id);
                    if (!targetRec) return null;
                    return (
                      <line
                        key={`q-edge-${hit.id}`}
                        x1={toSvgX(lastQueryResult.queryCoords2D!.x)}
                        y1={toSvgY(lastQueryResult.queryCoords2D!.y)}
                        x2={toSvgX(targetRec.coords2D.x)}
                        y2={toSvgY(targetRec.coords2D.y)}
                        stroke="#2563EB"
                        strokeDasharray="4 3"
                        strokeWidth="1.5"
                      />
                    );
                  })}
                  <g
                    transform={`translate(${toSvgX(lastQueryResult.queryCoords2D.x)}, ${toSvgY(
                      lastQueryResult.queryCoords2D.y,
                    )})`}
                  >
                    <circle r="7" fill="#FFFFFF" stroke="#DC2626" strokeWidth="2.5" />
                    <text
                      y="-11"
                      textAnchor="middle"
                      className="fill-red-700 text-[9px] font-mono font-semibold"
                    >
                      QUERY
                    </text>
                  </g>
                </>
              )}

              {/* Nodes */}
              {records.map((rec) => {
                const cx = toSvgX(rec.coords2D.x);
                const cy = toSvgY(rec.coords2D.y);
                const color = docColorMap.get(rec.fileName) ?? '#2563EB';
                const isSelected = rec.id === activeRecord?.id;
                const isSummary = rec.recordType !== 'chunk';

                return (
                  <g
                    key={rec.id}
                    transform={`translate(${cx}, ${cy})`}
                    onClick={() => onSelectNode(rec.id)}
                    onMouseEnter={() => setHoveredNodeId(rec.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    className="cursor-pointer"
                  >
                    {isSummary ? (
                      <polygon
                        points="0,-6.5 6.5,0 0,6.5 -6.5,0"
                        fill={color}
                        stroke={isSelected ? '#0F172A' : '#FFFFFF'}
                        strokeWidth={isSelected ? 2 : 1.2}
                      />
                    ) : (
                      <circle
                        r={isSelected ? 6.5 : 4.8}
                        fill={color}
                        stroke={isSelected ? '#0F172A' : '#FFFFFF'}
                        strokeWidth={isSelected ? 2 : 1.2}
                      />
                    )}
                  </g>
                );
              })}
            </svg>

            {hoveredRecord && (
              <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-xs">
                <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-slate-500">
                  <span>{hoveredRecord.id}</span>
                  <span>
                    {hoveredRecord.fileName} · {hoveredRecord.recordType}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-800 truncate">{hoveredRecord.text}</p>
              </div>
            )}
          </div>

          {/* Document Color Legend */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            {Array.from(docColorMap.entries()).map(([name, color]) => (
              <div key={name} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
                <span className="truncate max-w-[180px]">{name}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Pairwise Cosine Similarity Heatmap */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Pairwise Similarity Matrix
            </h2>
            <p className="text-xs text-slate-500">
              Cosine similarity across first {similarityMatrix.subset.length} collection nodes (click cell to inspect)
            </p>
          </div>

          <div className="overflow-auto flex-1 flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div
              className="grid gap-0.5"
              style={{
                gridTemplateColumns: `repeat(${similarityMatrix.subset.length}, minmax(10px, 14px))`,
              }}
            >
              {similarityMatrix.matrix.map((row, rIdx) =>
                row.map((val, cIdx) => {
                  const clamped = Math.max(0, Math.min(1, val));
                  const alpha = 0.08 + clamped * 0.85;
                  const nodeA = similarityMatrix.subset[rIdx];
                  const nodeB = similarityMatrix.subset[cIdx];
                  return (
                    <button
                      key={`${nodeA.id}-${nodeB.id}`}
                      type="button"
                      onClick={() => onSelectNode(nodeA.id)}
                      title={`${nodeA.id} ↔ ${nodeB.id}: cos=${val.toFixed(3)}`}
                      className="h-3.5 w-3.5 rounded-[2px] focus:outline-1 focus:outline-slate-900"
                      style={{
                        backgroundColor:
                          rIdx === cIdx
                            ? '#0F172A'
                            : `rgba(37, 99, 235, ${alpha.toFixed(2)})`,
                      }}
                    />
                  );
                }),
              )}
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between text-[11px] font-mono text-slate-500">
            <span>0.00 (orthogonal)</span>
            <span>1.00 (identical)</span>
          </div>
        </section>
      </div>

      {/* Bottom Row: Records Table + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[180px]">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Filter records by ID, file, or text..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
            </div>

            {docNames.length > 1 && (
              <select
                value={fileFilter}
                onChange={(e) => setFileFilter(e.target.value)}
                aria-label="Filter by source file"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 max-w-[180px]"
              >
                <option value="all">All Files ({docNames.length})</option>
                {docNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'chunk', label: 'Chunks' },
                  { id: 'summary_section', label: 'Sections' },
                  { id: 'executive_summary', label: 'Exec' },
                ] as Array<{ id: RecordType | 'all'; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTypeFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    typeFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-96 overflow-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Node ID</th>
                  <th className="py-2.5 px-3 font-semibold">Type</th>
                  <th className="py-2.5 px-3 font-semibold">Source File</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Tokens</th>
                  <th className="py-2.5 px-3 font-semibold text-right">L2 Norm</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map((rec) => {
                  const selected = rec.id === activeRecord?.id;
                  return (
                    <tr
                      key={rec.id}
                      onClick={() => onSelectNode(rec.id)}
                      className={`cursor-pointer transition-colors ${
                        selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-900 truncate max-w-[160px]">
                        {rec.id}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{rec.recordType}</td>
                      <td className="py-2 px-3 text-slate-700 truncate max-w-[150px]">
                        {rec.fileName}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-600">
                        {rec.metadata.token_estimate}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-600">
                        {rec.norm.toFixed(3)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Node Detail Inspector */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          {activeRecord ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 font-mono truncate">
                    {activeRecord.id}
                  </h3>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {activeRecord.fileName} · {activeRecord.recordType} ·{' '}
                    {activeRecord.embedding.length} dims
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRawNodeContent((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                >
                  <Eye className="h-3 w-3" aria-hidden="true" />
                  {showRawNodeContent ? 'Hide Metadata' : '_node_content'}
                </button>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 leading-relaxed max-h-44 overflow-y-auto whitespace-pre-wrap">
                {activeRecord.text}
              </div>

              {showRawNodeContent && (
                <pre className="rounded-lg border border-slate-200 bg-slate-900 p-3 text-[11px] font-mono text-slate-100 overflow-auto max-h-44">
                  {JSON.stringify(activeRecord.metadata, null, 2)}
                </pre>
              )}

              <div>
                <div className="text-xs font-semibold text-slate-600 mb-1.5">
                  Embedding Slice (first 8 dims)
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-mono tabular-nums text-slate-700 overflow-x-auto">
                  [{activeRecord.embedding.slice(0, 8).map((v) => v.toFixed(5)).join(', ')}, ...]
                </div>
              </div>

              {nearestNeighbors.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-600 mb-1.5">
                    Nearest Semantic Neighbors in Collection
                  </div>
                  <div className="space-y-1.5">
                    {nearestNeighbors.map(({ record, score }) => (
                      <button
                        key={record.id}
                        type="button"
                        onClick={() => onSelectNode(record.id)}
                        className="w-full text-left rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                          <span className="text-slate-800 truncate">{record.id}</span>
                          <span className="text-blue-700 tabular-nums font-semibold">
                            cos {score.toFixed(4)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 truncate">{record.text}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-slate-500">Select any vector node to inspect.</p>
          )}
        </section>
      </div>
    </div>
  );
};
