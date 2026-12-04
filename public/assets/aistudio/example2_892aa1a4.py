from pathlib import Path
import sys
from typing import Any, Literal

from llama_index.core import Settings, SimpleDirectoryReader, SummaryIndex
from llama_index.core.base.base_selector import SingleSelection
from llama_index.core.node_parser import SentenceSplitter
from llama_index.core.prompts import PromptTemplate
from llama_index.core.query_engine.router_query_engine import RouterQueryEngine
from llama_index.core.selectors import PydanticSingleSelector
from llama_index.core.tools import QueryEngineTool
from llama_index.core.types import BasePydanticProgram
from llama_index.embeddings.ollama import OllamaEmbedding
from llama_index.llms.ollama import Ollama
from pydantic import BaseModel
from chroma_store import build_vector_index

project_root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(project_root))

class RouteChoice(BaseModel):
    index: Literal[1, 2]
    reason: str


class OllamaSelectionProgram(BasePydanticProgram[SingleSelection]):
    def __init__(self, llm: Ollama):
        self.llm = llm
        self.prompt = PromptTemplate(
            "Choose exactly one of these {num_choices} options for the question.\n"
            "{context_list}\n"
            "Question: {query_str}\n"
            "Return the option's number as index and give a short reason."
        )

    @property
    def output_cls(self) -> type[SingleSelection]:
        return SingleSelection

    def __call__(self, *_args: Any, **kwargs: Any) -> SingleSelection:
        if kwargs["num_choices"] != 2:
            raise ValueError("The Ollama selector requires exactly two choices.")
        choice = self.llm.structured_predict(RouteChoice, self.prompt, **kwargs)
        return SingleSelection(index=choice.index, reason=choice.reason)

    async def acall(self, *_args: Any, **kwargs: Any) -> SingleSelection:
        if kwargs["num_choices"] != 2:
            raise ValueError("The Ollama selector requires exactly two choices.")
        choice = await self.llm.astructured_predict(RouteChoice, self.prompt, **kwargs)
        return SingleSelection(index=choice.index, reason=choice.reason)


def main():
    llm = Ollama(model="qwen2.5:3b", context_window=4096, request_timeout=600.0)
    Settings.llm = llm
    embed_model = OllamaEmbedding(
        model_name="nomic-embed-text",
        query_instruction="search_query:",
        text_instruction="search_document:",
    )
    Settings.embed_model = embed_model

    pdf_path = Path(__file__).with_name("MadhanmohanS.pdf")
    documents = SimpleDirectoryReader(input_files=[str(pdf_path)]).load_data()
    nodes = SentenceSplitter(
        chunk_size=1024,
        id_func=lambda i, document: f"{document.hash}-{i}",
    ).get_nodes_from_documents(documents)

    summary_index = SummaryIndex(nodes)
    vector_index = build_vector_index(nodes, embed_model)
    summary_query_engine = summary_index.as_query_engine(
        response_mode="tree_summarize",
        use_async=False,
    )
    vector_query_engine = vector_index.as_query_engine()

    summary_tool = QueryEngineTool.from_defaults(
        query_engine=summary_query_engine,
        description="Useful for summarization questions related to MadhanmohanS Resume",
    )
    vector_tool = QueryEngineTool.from_defaults(
        query_engine=vector_query_engine,
        description="Useful for retrieving specific context from the MadhanmohanS Resume.",
    )
    query_engine = RouterQueryEngine(
        selector=PydanticSingleSelector.from_defaults(program=OllamaSelectionProgram(llm)),
        query_engine_tools=[summary_tool, vector_tool],
        verbose=True,
    )

    response = query_engine.query("What is the summary of the document?")
    print(str(response))
    print(len(response.source_nodes))

    for question in (
        "what is the education qualification of MadhanmohanS?",
        "Which company does MadhanmohanS work at the latest?",
        "How is the MadhanmohanS profile?",
    ):
        response = query_engine.query(question)
        print(str(response))


if __name__ == "__main__":
    main()
