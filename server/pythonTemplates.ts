import type { ProviderId, PythonExportBundle } from '../src/types/indexing';

export function buildPythonInteropBundle(params: {
  collectionName: string;
  chatProvider: ProviderId;
  chatModel: string;
  embedProvider: ProviderId;
  embedModel: string;
  dimensions: number;
  chromaUrl?: string;
}): PythonExportBundle {
  const isRemoteChroma = Boolean(params.chromaUrl && params.chromaUrl.startsWith('http'));

  const chromaStorePy = `import hashlib
import json
import os
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

import chromadb
from chromadb.config import Settings as ChromaSettings
from llama_index.core import VectorStoreIndex
from llama_index.core.base.embeddings.base import BaseEmbedding
from llama_index.core.schema import BaseNode, MetadataMode
from llama_index.vector_stores.chroma import ChromaVectorStore


def get_chroma_client() -> chromadb.ClientAPI:
    """
    Connects to a shared ChromaDB HTTP server if CHROMA_URL is set,
    otherwise opens the cross-platform local PersistentClient at ./chroma_db.
    """
    chroma_url = os.environ.get("CHROMA_URL", "${isRemoteChroma ? params.chromaUrl : ''}").strip()
    if chroma_url:
        parsed = urlparse(chroma_url)
        host = parsed.hostname or "localhost"
        port = parsed.port or (443 if parsed.scheme == "https" else 8000)
        return chromadb.HttpClient(
            host=host,
            port=port,
            ssl=(parsed.scheme == "https"),
            settings=ChromaSettings(anonymized_telemetry=False),
        )

    db_path = Path(__file__).with_name("chroma_db")
    db_path.mkdir(parents=True, exist_ok=True)
    return chromadb.PersistentClient(
        path=str(db_path),
        settings=ChromaSettings(anonymized_telemetry=False),
    )


def build_vector_index(
    nodes: list[BaseNode],
    embed_model: BaseEmbedding,
    collection_name: Optional[str] = None,
) -> VectorStoreIndex:
    """
    Connects to an existing IndexLab Chroma collection (when collection_name is passed
    or COLLECTION_NAME env var is set) or builds/caches a deterministic rag-{sha256[:56]} collection.
    """
    client = get_chroma_client()
    target_name = collection_name or os.environ.get("COLLECTION_NAME", "${params.collectionName}").strip()

    if target_name:
        existing_names = {c.name for c in client.list_collections()}
        if target_name in existing_names:
            collection = client.get_collection(name=target_name, embedding_function=None)
            vector_store = ChromaVectorStore(chroma_collection=collection)
            return VectorStoreIndex.from_vector_store(vector_store, embed_model=embed_model)

    nodes = [node for node in nodes if node.get_content(metadata_mode=MetadataMode.EMBED).strip()]
    if not nodes:
        raise ValueError("The document contains no text to embed.")

    cache_input = {
        "type": embed_model.class_name(),
        "model": embed_model.model_name,
        "dimensions": getattr(embed_model, "dimensions", ${params.dimensions}),
        "nodes": [
            [node.node_id, node.get_content(metadata_mode=MetadataMode.EMBED)]
            for node in nodes
        ],
    }
    fingerprint = hashlib.sha256(
        json.dumps(cache_input, ensure_ascii=False).encode("utf-8")
    ).hexdigest()

    final_name = target_name or f"rag-{fingerprint[:56]}"
    collection = client.get_or_create_collection(
        name=final_name,
        embedding_function=None,
    )
    vector_store = ChromaVectorStore(chroma_collection=collection)
    index = VectorStoreIndex.from_vector_store(vector_store, embed_model=embed_model)

    node_ids = [node.node_id for node in nodes]
    if len(set(node_ids)) != len(node_ids):
        raise ValueError("Duplicate document chunk IDs; cannot safely persist embeddings.")
    existing_ids = set(collection.get(ids=node_ids, include=[])["ids"])
    missing_nodes = [node for node in nodes if node.node_id not in existing_ids]
    if missing_nodes:
        index.insert_nodes(missing_nodes)
    return index
`;

  const providerSetupSnippet =
    params.chatProvider === 'aicredits' || params.embedProvider === 'aicredits'
      ? `    # AICredits Unified Gateway (OpenAI-compatible)
    from llama_index.llms.openai_like import OpenAILike
    from llama_index.embeddings.openai import OpenAIEmbedding

    api_key = os.environ["AICREDIT_API_KEY"]
    base_url = os.environ.get("AICREDIT_BASE_URL", "https://api.aicredits.in/v1")

    llm = OpenAILike(
        model="${params.chatModel}",
        api_base=base_url,
        api_key=api_key,
        is_chat_model=True,
        context_window=128000,
    )
    embed_model = OpenAIEmbedding(
        model_name="${params.embedModel}",
        api_base=base_url,
        api_key=api_key,
    )`
      : params.chatProvider === 'ollama' || params.embedProvider === 'ollama'
        ? `    # Local Ollama (Zero API Cost — ideal on Windows/Desktop)
    from llama_index.embeddings.ollama import OllamaEmbedding
    from llama_index.llms.ollama import Ollama

    ollama_url = os.environ.get("OLLAMA_BASE_URL", "http://localhost:11434")
    llm = Ollama(
        model="${params.chatModel}",
        base_url=ollama_url,
        context_window=4096,
        request_timeout=600.0,
    )
    embed_model = OllamaEmbedding(
        model_name="${params.embedModel}",
        base_url=ollama_url,
        query_instruction="search_query:",
        text_instruction="search_document:",
    )`
        : `    # Google Gemini (matches IndexLab default vector space)
    from llama_index.llms.google_genai import GoogleGenAI
    from llama_index.embeddings.google_genai import GoogleGenAIEmbedding

    api_key = os.environ["GEMINI_API_KEY"]
    llm = GoogleGenAI(model="${params.chatModel}", api_key=api_key)
    embed_model = GoogleGenAIEmbedding(
        model_name="${params.embedModel}",
        api_key=api_key,
        embedding_config={"output_dimensionality": ${params.dimensions}},
    )`;

  const example2Py = `import json
import os
from pathlib import Path
from typing import Any, Literal

from llama_index.core import Document, Settings, SimpleDirectoryReader, SummaryIndex
from llama_index.core.base.base_selector import SingleSelection
from llama_index.core.node_parser import SentenceSplitter
from llama_index.core.prompts import PromptTemplate
from llama_index.core.query_engine.router_query_engine import RouterQueryEngine
from llama_index.core.schema import TextNode
from llama_index.core.selectors import PydanticSingleSelector
from llama_index.core.tools import QueryEngineTool
from llama_index.core.types import BasePydanticProgram
from pydantic import BaseModel

from chroma_store import build_vector_index, get_chroma_client


class RouteChoice(BaseModel):
    index: Literal[1, 2]
    reason: str


class StructuredSelectionProgram(BasePydanticProgram[SingleSelection]):
    def __init__(self, llm: Any):
        self.llm = llm
        self.prompt = PromptTemplate(
            "Choose exactly one of these {num_choices} options for the question.\\n"
            "{context_list}\\n"
            "Question: {query_str}\\n"
            "Return the option's number as index and give a short reason."
        )

    @property
    def output_cls(self) -> type[SingleSelection]:
        return SingleSelection

    def __call__(self, *_args: Any, **kwargs: Any) -> SingleSelection:
        if kwargs["num_choices"] != 2:
            raise ValueError("The selector requires exactly two choices.")
        choice = self.llm.structured_predict(RouteChoice, self.prompt, **kwargs)
        return SingleSelection(index=choice.index, reason=choice.reason)

    async def acall(self, *_args: Any, **kwargs: Any) -> SingleSelection:
        if kwargs["num_choices"] != 2:
            raise ValueError("The selector requires exactly two choices.")
        choice = await self.llm.astructured_predict(RouteChoice, self.prompt, **kwargs)
        return SingleSelection(index=choice.index, reason=choice.reason)


def load_nodes_from_chroma_or_file(collection_name: str) -> list[TextNode]:
    """
    Reads existing nodes directly from the ChromaDB collection created by IndexLab.
    Falls back to reading a local PDF/MD file in the working directory if empty.
    """
    client = get_chroma_client()
    existing = {c.name for c in client.list_collections()}
    if collection_name in existing:
        collection = client.get_collection(name=collection_name, embedding_function=None)
        got = collection.get(include=["documents", "metadatas"])
        nodes: list[TextNode] = []
        for idx, node_id in enumerate(got.get("ids", [])):
            meta = (got.get("metadatas") or [{}])[idx] or {}
            doc_text = (got.get("documents") or [""])[idx] or ""
            raw_node = meta.get("_node_content")
            if isinstance(raw_node, str):
                try:
                    parsed = json.loads(raw_node)
                    nodes.append(TextNode(id_=node_id, text=parsed.get("text", doc_text), metadata=meta))
                    continue
                except json.JSONDecodeError:
                    pass
            nodes.append(TextNode(id_=node_id, text=doc_text, metadata=meta))
        if nodes:
            return nodes

    docs_dir = Path(__file__).with_name("docs")
    if docs_dir.is_dir():
        docs = SimpleDirectoryReader(input_dir=str(docs_dir), recursive=True).load_data()
        if docs:
            return SentenceSplitter(
                chunk_size=1024,
                id_func=lambda i, document: f"{document.hash}-{i}",
            ).get_nodes_from_documents(docs)

    for candidate in ("MadhanmohanS.pdf", "MadhanmohanS_Resume.md"):
        local_path = Path(__file__).with_name(candidate)
        if local_path.exists():
            docs = SimpleDirectoryReader(input_files=[str(local_path)]).load_data()
            return SentenceSplitter(
                chunk_size=1024,
                id_func=lambda i, document: f"{document.hash}-{i}",
            ).get_nodes_from_documents(docs)

    raise FileNotFoundError(
        f"Collection '{collection_name}' not found in ChromaDB and no local ./docs or sample file present. "
        "Run hydrate_chroma.py with your exported collection JSON or connect CHROMA_URL."
    )


def main() -> None:
${providerSetupSnippet}
    Settings.llm = llm
    Settings.embed_model = embed_model

    collection_name = os.environ.get("COLLECTION_NAME", "${params.collectionName}")
    nodes = load_nodes_from_chroma_or_file(collection_name)

    # 1. SummaryIndex over the loaded nodes (plus any pre-built summary nodes)
    summary_index = SummaryIndex(nodes)
    # 2. VectorStoreIndex backed by the exact ChromaDB collection built in IndexLab
    vector_index = build_vector_index(nodes, embed_model, collection_name=collection_name)

    summary_query_engine = summary_index.as_query_engine(
        response_mode="tree_summarize",
        use_async=False,
    )
    vector_query_engine = vector_index.as_query_engine(similarity_top_k=4)

    summary_tool = QueryEngineTool.from_defaults(
        query_engine=summary_query_engine,
        description="Useful for summarization questions and holistic profile evaluation.",
    )
    vector_tool = QueryEngineTool.from_defaults(
        query_engine=vector_query_engine,
        description="Useful for retrieving specific facts, companies, qualifications, and technical context.",
    )
    query_engine = RouterQueryEngine(
        selector=PydanticSingleSelector.from_defaults(program=StructuredSelectionProgram(llm)),
        query_engine_tools=[summary_tool, vector_tool],
        verbose=True,
    )

    for question in (
        "What is the summary of the document?",
        "What is the education qualification of MadhanmohanS?",
        "Which company does MadhanmohanS work at the latest?",
        "How is the MadhanmohanS profile?",
    ):
        print(f"\\n=== Query: {question} ===")
        response = query_engine.query(question)
        print(str(response))
        print(f"Source nodes used: {len(response.source_nodes)}")


if __name__ == "__main__":
    main()
`;

  const hydrateChromaPy = `"""
Cross-platform (Windows / macOS / Linux) hydrator that loads an IndexLab
exported JSON bundle into a local PersistentClient at ./chroma_db so
example2.py can query it immediately offline.
"""
import json
import sys
from pathlib import Path

import chromadb
from chromadb.config import Settings as ChromaSettings


def hydrate(bundle_path: Path) -> None:
    raw = json.loads(bundle_path.read_text(encoding="utf-8"))
    docs = raw.get("documents", [raw] if "vectorRecords" in raw else [])
    if not docs:
        raise ValueError("No documents with vectorRecords found in JSON bundle.")

    db_path = Path(__file__).with_name("chroma_db")
    db_path.mkdir(parents=True, exist_ok=True)
    client = chromadb.PersistentClient(
        path=str(db_path),
        settings=ChromaSettings(anonymized_telemetry=False),
    )

    for doc in docs:
        col_name = doc.get("collectionName") or "${params.collectionName}"
        records = doc.get("vectorRecords", [])
        if not records:
            continue
        col = client.get_or_create_collection(
            name=col_name,
            embedding_function=None,
            metadata={
                "embedding_provider": doc.get("embeddingProvider", "${params.embedProvider}"),
                "embedding_model": doc.get("embeddingModel", "${params.embedModel}"),
                "dimensions": int(doc.get("dimensions", ${params.dimensions})),
            },
        )
        col.upsert(
            ids=[r["id"] for r in records],
            embeddings=[r["embedding"] for r in records],
            documents=[r["text"] for r in records],
            metadatas=[r["metadata"] for r in records],
        )
        print(f"Hydrated {len(records)} records into collection '{col_name}' at {db_path}")


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name("indexlab_bundle.json")
    hydrate(target)
`;

  const requirementsTxt = `chromadb>=1.0.0
llama-index-core>=0.12.0
llama-index-vector-stores-chroma>=0.4.0
llama-index-llms-google-genai>=0.1.0
llama-index-embeddings-google-genai>=0.1.0
llama-index-llms-openai-like>=0.3.0
llama-index-embeddings-openai>=0.3.0
llama-index-llms-ollama>=0.5.0
llama-index-embeddings-ollama>=0.5.0
pydantic>=2.0.0
`;

  const windowsRunCmds = [
    'py -m venv .venv',
    '.venv\\Scripts\\Activate.ps1',
    'pip install -r requirements.txt',
    'py hydrate_chroma.py indexlab_bundle.json',
    `$env:COLLECTION_NAME="${params.collectionName}"`,
    'py example2.py',
  ];

  return {
    chromaStorePy,
    example2Py,
    hydrateChromaPy,
    requirementsTxt,
    windowsRunCmds,
    collectionName: params.collectionName,
  };
}
