import type { ChunkConfig, RawChunkPreview, VectorRecord } from '../types/indexing';

/**
 * Computes a deterministic hex hash (SHA-256 in browser/Node when available,
 * falling back to synchronous FNV-1a mix for instant keystroke previews).
 */
export function fastDeterministicHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}${part1}${part2}`;
}

export async function sha256HexBrowser(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return fastDeterministicHash(input).repeat(2).slice(0, 64);
}

export function estimateTokens(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(Math.max(words * 1.33, text.length / 4)));
}

function findSentenceBreak(text: string, targetEnd: number, minStart: number): number {
  const windowStart = Math.max(minStart + 40, targetEnd - 260);
  const slice = text.slice(windowStart, targetEnd);
  const matches = [...slice.matchAll(/(?:\n\n|[.!?]\s+|\n(?=#{1,6}\s|[-*]\s|\d+\.\s))/g)];
  if (matches.length > 0) {
    const last = matches[matches.length - 1];
    if (typeof last.index === 'number') {
      return windowStart + last.index + last[0].length;
    }
  }
  const spaceIdx = text.lastIndexOf(' ', targetEnd);
  if (spaceIdx > minStart + 40) {
    return spaceIdx + 1;
  }
  return targetEnd;
}

function splitByHeadingOrCode(text: string, chunkSize: number, overlap: number): Array<{ text: string; start: number; end: number; hint?: string }> {
  const lines = text.split(/\r?\n/);
  const blocks: Array<{ text: string; start: number; end: number; hint?: string }> = [];
  let currentLines: string[] = [];
  let blockStart = 0;
  let runningOffset = 0;
  let currentHint: string | undefined;

  const isBoundary = (line: string) =>
    /^#{1,4}\s+\S/.test(line) ||
    /^(export\s+)?(async\s+)?(function|class|interface|type|def|struct|impl)\s+\w+/.test(line.trim());

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineLen = line.length + (i < lines.length - 1 ? 1 : 0);
    const currentJoined = currentLines.join('\n');

    if (
      currentLines.length > 0 &&
      ((isBoundary(line) && currentJoined.length >= Math.min(240, chunkSize * 0.4)) ||
        currentJoined.length + line.length > chunkSize)
    ) {
      const content = currentJoined.trim();
      if (content.length > 0) {
        blocks.push({
          text: content,
          start: blockStart,
          end: runningOffset,
          hint: currentHint,
        });
      }
      const overlapChars = Math.min(overlap, currentJoined.length);
      const tail = overlapChars > 0 ? currentJoined.slice(-overlapChars) : '';
      currentLines = tail ? [tail, line] : [line];
      blockStart = Math.max(0, runningOffset - overlapChars);
      if (isBoundary(line)) {
        currentHint = line.replace(/^#+\s*/, '').trim().slice(0, 64);
      }
    } else {
      if (currentLines.length === 0 && isBoundary(line)) {
        currentHint = line.replace(/^#+\s*/, '').trim().slice(0, 64);
      }
      currentLines.push(line);
    }
    runningOffset += lineLen;
  }

  const remaining = currentLines.join('\n').trim();
  if (remaining.length > 0) {
    blocks.push({
      text: remaining,
      start: blockStart,
      end: runningOffset,
      hint: currentHint,
    });
  }
  return blocks;
}

/**
 * Deterministic chunker mirroring LlamaIndex's SentenceSplitter id_func
 * (`{docHash}-{i}`) while also supporting fixed-window and heading/code modes.
 */
export function chunkTextDeterministic(
  rawText: string,
  docHash: string,
  config: ChunkConfig,
): RawChunkPreview[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const chunkSize = Math.max(150, Math.min(4000, config.chunkSize || 1024));
  const overlap = Math.max(0, Math.min(Math.floor(chunkSize * 0.6), config.overlap || 0));

  if (config.strategy === 'heading_code') {
    const blocks = splitByHeadingOrCode(normalized, chunkSize, overlap);
    return blocks.map((b, idx) => ({
      id: `${docHash}-${idx}`,
      index: idx,
      text: b.text,
      startOffset: b.start,
      endOffset: b.end,
      tokenEstimate: estimateTokens(b.text),
      sectionHint: b.hint,
    }));
  }

  const results: RawChunkPreview[] = [];
  let cursor = 0;
  let index = 0;

  while (cursor < normalized.length) {
    const rawEnd = Math.min(normalized.length, cursor + chunkSize);
    let end = rawEnd;
    if (rawEnd < normalized.length && config.strategy === 'sentence') {
      end = findSentenceBreak(normalized, rawEnd, cursor);
    }

    const slice = normalized.slice(cursor, end).trim();
    if (slice.length > 0) {
      results.push({
        id: `${docHash}-${index}`,
        index,
        text: slice,
        startOffset: cursor,
        endOffset: end,
        tokenEstimate: estimateTokens(slice),
      });
      index += 1;
    }

    if (end >= normalized.length) break;
    const nextCursor = Math.max(cursor + 1, end - overlap);
    cursor = nextCursor;
  }

  return results;
}

export function l2Norm(vec: number[]): number {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) {
    sum += vec[i] * vec[i];
  }
  return Math.sqrt(sum);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Computes a fast 2D PCA projection using power-iteration over the centered
 * embedding covariance so high-dimensional embeddings map cleanly into [-1, 1].
 */
export function computePca2D(
  vectors: number[][],
  extraQuery?: number[],
): { points: Array<{ x: number; y: number }>; queryPoint?: { x: number; y: number } } {
  if (vectors.length === 0) {
    return { points: [], queryPoint: extraQuery ? { x: 0, y: 0 } : undefined };
  }
  const dims = vectors[0].length;
  if (dims === 0) {
    return {
      points: vectors.map(() => ({ x: 0, y: 0 })),
      queryPoint: extraQuery ? { x: 0, y: 0 } : undefined,
    };
  }
  if (vectors.length === 1) {
    return {
      points: [{ x: 0, y: 0 }],
      queryPoint: extraQuery ? { x: 0.35, y: 0.25 } : undefined,
    };
  }

  const mean = new Array<number>(dims).fill(0);
  for (const v of vectors) {
    for (let d = 0; d < dims; d++) {
      mean[d] += v[d];
    }
  }
  for (let d = 0; d < dims; d++) {
    mean[d] /= vectors.length;
  }

  const centered = vectors.map((v) => {
    const out = new Array<number>(dims);
    for (let d = 0; d < dims; d++) out[d] = v[d] - mean[d];
    return out;
  });

  const powerIteration = (mat: number[][], seedShift: number): number[] => {
    let w = new Array<number>(dims).fill(0).map((_, idx) => Math.sin(idx * 1.37 + seedShift) + 0.5);
    const normInit = l2Norm(w) || 1;
    w = w.map((val) => val / normInit);

    for (let iter = 0; iter < 18; iter++) {
      const next = new Array<number>(dims).fill(0);
      for (const row of mat) {
        let proj = 0;
        for (let d = 0; d < dims; d++) proj += row[d] * w[d];
        for (let d = 0; d < dims; d++) next[d] += proj * row[d];
      }
      const n = l2Norm(next);
      if (n < 1e-9) break;
      w = next.map((val) => val / n);
    }
    return w;
  };

  const pc1 = powerIteration(centered, 0.3);
  const deflated = centered.map((row) => {
    let proj = 0;
    for (let d = 0; d < dims; d++) proj += row[d] * pc1[d];
    return row.map((val, d) => val - proj * pc1[d]);
  });
  const pc2 = powerIteration(deflated, 2.1);

  const project = (vec: number[]) => {
    let x = 0;
    let y = 0;
    for (let d = 0; d < dims; d++) {
      const c = vec[d] - mean[d];
      x += c * pc1[d];
      y += c * pc2[d];
    }
    return { x, y };
  };

  const rawPoints = vectors.map(project);
  const rawQuery = extraQuery ? project(extraQuery) : undefined;

  const allX = rawPoints.map((p) => p.x).concat(rawQuery ? [rawQuery.x] : []);
  const allY = rawPoints.map((p) => p.y).concat(rawQuery ? [rawQuery.y] : []);
  const maxAbsX = Math.max(1e-6, ...allX.map((v) => Math.abs(v)));
  const maxAbsY = Math.max(1e-6, ...allY.map((v) => Math.abs(v)));

  return {
    points: rawPoints.map((p) => ({
      x: Number((p.x / maxAbsX).toFixed(4)),
      y: Number((p.y / maxAbsY).toFixed(4)),
    })),
    queryPoint: rawQuery
      ? {
          x: Number((rawQuery.x / maxAbsX).toFixed(4)),
          y: Number((rawQuery.y / maxAbsY).toFixed(4)),
        }
      : undefined,
  };
}

export function computeSimilarityMatrix(records: VectorRecord[]): number[][] {
  const n = records.length;
  const matrix: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    matrix[i][i] = 1;
    for (let j = i + 1; j < n; j++) {
      const sim = cosineSimilarity(records[i].embedding, records[j].embedding);
      matrix[i][j] = sim;
      matrix[j][i] = sim;
    }
  }
  return matrix;
}
