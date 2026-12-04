import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, FileText } from 'lucide-react';
import type { IndexedDocument } from '../types/indexing';

interface SummaryIndexTabProps {
  document: IndexedDocument | null;
  onInspectNode: (nodeId: string) => void;
  onGoToUpload: () => void;
}

export const SummaryIndexTab: React.FC<SummaryIndexTabProps> = ({
  document,
  onInspectNode,
  onGoToUpload,
}) => {
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  if (!document) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <FileText className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">No Summary Index Selected</h2>
        <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
          Upload a file or run one of the built-in ChromaDB examples to inspect its generated Executive Abstract and Hierarchical Section Summaries.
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

  const { summaryIndex } = document;
  const toggleSection = (id: string) =>
    setExpandedSections((prev) => ({ ...prev, [id]: prev[id] === false }));

  return (
    <div className="space-y-6">
      {/* Header Summary Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">{document.fileName}</h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono">
            <span>{summaryIndex.documentType}</span>
            <span aria-hidden="true">·</span>
            <span>
              {summaryIndex.providerUsed}/{summaryIndex.modelUsed}
            </span>
            <span aria-hidden="true">·</span>
            <span>collection: {document.collectionName}</span>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <h3 className="text-xs font-semibold text-slate-500 mb-1.5">Executive Abstract</h3>
            <p className="text-sm text-slate-800 leading-relaxed max-w-4xl">
              {summaryIndex.executiveSummary}
            </p>
          </div>

          {summaryIndex.treeSummary && (
            <div className="pt-4 border-t border-slate-200">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <h3 className="text-xs font-semibold text-slate-500">
                  Tree-Summarized Synthesis (SummaryIndex Tool Context)
                </h3>
                <button
                  type="button"
                  onClick={() => onInspectNode(`${document.docHash}-exec-summary`)}
                  className="inline-flex items-center gap-1 text-xs font-mono text-blue-600 hover:text-blue-700"
                >
                  Inspect Chroma Node
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed max-w-4xl">
                {summaryIndex.treeSummary}
              </p>
            </div>
          )}

          {summaryIndex.keyThemes.length > 0 && (
            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-500">Key Themes:</span>
              {summaryIndex.keyThemes.map((theme, idx) => (
                <React.Fragment key={theme}>
                  {idx > 0 && <span aria-hidden="true" className="text-slate-300">/</span>}
                  <span>{theme}</span>
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Hierarchical Section Summaries */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Hierarchical Section Nodes ({summaryIndex.sections.length})
          </h3>
          <span className="text-xs text-slate-500">
            Stored in ChromaDB as summary_section records linked to source chunks
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {summaryIndex.sections.map((sec, idx) => {
            const isOpen = expandedSections[sec.id] !== false;
            return (
              <div key={sec.id} className="px-6 py-4">
                <button
                  type="button"
                  onClick={() => toggleSection(sec.id)}
                  className="w-full flex items-center justify-between gap-4 text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                    )}
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {String(idx + 1).padStart(2, '0')}. {sec.title}
                    </span>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    {sec.chunkIds.length} linked chunk(s)
                  </span>
                </button>

                {isOpen && (
                  <div className="mt-3 pl-6.5 space-y-3">
                    <p className="text-sm text-slate-700 leading-relaxed">{sec.summary}</p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                      {sec.keywords.length > 0 && (
                        <div className="text-slate-500">
                          <span className="font-medium text-slate-600">Keywords: </span>
                          {sec.keywords.join(' · ')}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-slate-500 font-medium">Chroma Nodes:</span>
                        <button
                          type="button"
                          onClick={() => onInspectNode(`${document.docHash}-sec-${idx + 1}`)}
                          className="font-mono text-blue-600 hover:underline"
                        >
                          {document.docHash}-sec-{idx + 1}
                        </button>
                        {sec.chunkIds.map((cid) => (
                          <button
                            key={cid}
                            type="button"
                            onClick={() => onInspectNode(cid)}
                            className="font-mono text-slate-600 hover:text-blue-600 hover:underline"
                          >
                            {cid}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
