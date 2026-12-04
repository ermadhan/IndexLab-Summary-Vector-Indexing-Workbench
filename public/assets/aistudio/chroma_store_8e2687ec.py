import hashlib
import json
from pathlib import Path

import chromadb
from chromadb.config import Settings as ChromaSettings
from llama_index.core import VectorStoreIndex
from llama_index.core.base.embeddings.base import BaseEmbedding
from llama_index.core.schema import BaseNode, MetadataMode
from llama_index.vector_stores.chroma import ChromaVectorStore


def build_vector_index(nodes: list[BaseNode], embed_model: BaseEmbedding) -> VectorStoreIndex:
    nodes = [node for node in nodes if node.get_content(metadata_mode=MetadataMode.EMBED).strip()]
    if not nodes:
        raise ValueError("The PDF contains no text to embed.")

    cache_input = {
        "type": embed_model.class_name(),
        "model": embed_model.model_name,
        "api_base": getattr(embed_model, "api_base", None),
        "base_url": getattr(embed_model, "base_url", None),
        "dimensions": getattr(embed_model, "dimensions", None),
        "text_instruction": getattr(embed_model, "text_instruction", None),
        "query_instruction": getattr(embed_model, "query_instruction", None),
        "additional_kwargs": getattr(embed_model, "additional_kwargs", None),
        "ollama_additional_kwargs": getattr(embed_model, "ollama_additional_kwargs", None),
        "nodes": [
            [node.node_id, node.get_content(metadata_mode=MetadataMode.EMBED)]
            for node in nodes
        ],
    }
    fingerprint = hashlib.sha256(
        json.dumps(cache_input, ensure_ascii=False).encode("utf-8")
    ).hexdigest()

    db_path = Path(__file__).with_name("chroma_db")
    client = chromadb.PersistentClient(
        path=str(db_path), settings=ChromaSettings(anonymized_telemetry=False)
    )
    collection = client.get_or_create_collection(
        name=f"rag-{fingerprint[:56]}", embedding_function=None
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
