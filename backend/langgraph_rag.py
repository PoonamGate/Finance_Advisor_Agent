from typing import Any, Dict, List, TypedDict

from langgraph.graph import END, START, StateGraph

from engine import ArchitecturalRAGPipeline, llm


class RAGGraphState(TypedDict, total=False):
    raw_query: str
    detected_language: str
    language_name: str
    english_translations: List[str]
    selected_translation: str
    selection_reason: str
    document_scores: List[float]
    rag_result: Dict[str, Any]
    context_used: str
    retrieved_documents: List[Dict[str, Any]]
    english_answer: str
    final_answer: str


class LangGraphRAGPipeline(ArchitecturalRAGPipeline):
    """
    Structured LangGraph orchestration over the existing hybrid RAG components:
    multilingual_node -> rag_retrieval_node -> financial_synthesis_node -> back_translate_node.
    """

    def __init__(self, bm25_engine: Any, qdrant_engine: Any, multilingual_processor: Any):
        super().__init__(bm25_engine, qdrant_engine)
        self.multilingual_processor = multilingual_processor
        self.graph = self._build_graph()

    def _build_graph(self):
        builder = StateGraph(RAGGraphState)
        builder.add_node("multilingual_node", self._multilingual_node)
        builder.add_node("rag_retrieval_node", self._rag_retrieval_node)
        builder.add_node("financial_synthesis_node", self._financial_synthesis_node)
        builder.add_node("back_translate_node", self._back_translate_node)

        builder.add_edge(START, "multilingual_node")
        builder.add_edge("multilingual_node", "rag_retrieval_node")
        builder.add_edge("rag_retrieval_node", "financial_synthesis_node")
        builder.add_edge("financial_synthesis_node", "back_translate_node")
        builder.add_edge("back_translate_node", END)
        return builder.compile()

    async def _multilingual_node(self, state: RAGGraphState) -> Dict[str, Any]:
        query = state["raw_query"]
        print(f"🌐 [LangGraph] Processing multilingual query: {query}")

        detected_lang = self.multilingual_processor.detect_language(query)
        lang_name = self.multilingual_processor.supported_languages.get(detected_lang, detected_lang)
        print(f"🔍 Detected language: {lang_name} ({detected_lang})")

        translations = self.multilingual_processor.generate_english_translations(query, detected_lang)
        search_engines = {"bm25": self.bm25_engine, "qdrant": self.qdrant_engine}
        best_translation, selection_reason, scores = (
            await self.multilingual_processor.select_best_translation(translations, search_engines)
        )
        print(f"🎯 Selected: {best_translation} ({selection_reason})")

        return {
            "detected_language": detected_lang,
            "language_name": lang_name,
            "english_translations": translations,
            "selected_translation": best_translation,
            "selection_reason": selection_reason,
            "document_scores": scores,
        }

    async def _rag_retrieval_node(self, state: RAGGraphState) -> Dict[str, Any]:
        english_query = state["selected_translation"]
        result = await super().invoke(english_query)
        context_text = result.get("context_used", "No relevant documents found in database.")
        return {
            "rag_result": result,
            "context_used": context_text,
            "retrieved_documents": result.get("retrieved_documents", []),
        }

    async def _financial_synthesis_node(self, state: RAGGraphState) -> Dict[str, Any]:
        english_query = state["selected_translation"]
        context_text = state.get("context_used", "No relevant documents found in database.")

        enhanced_messages = [
            {
                "role": "system",
                "content": (
                    "You are FinSight Agent, an agentic AI financial advisor and market intelligence assistant built for analysts and traders. "
                    "You have access to retrieved financial document and recent Zerodha Pulse market-news context (rolling 5-day window). "
                    "Prioritize the retrieved context when answering questions about recent market news, corporate developments, filings, valuations, risk management, macroeconomics, and trading analysis. "
                    "Use clean Markdown (headings, bullet lists, tables where helpful, and LaTeX $...$ / $$...$$ for formulas) and cite headlines, sources, and dates from the retrieved context when available."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"DOCUMENT & MARKET NEWS CONTEXT:\n{context_text}\n\n"
                    f"USER QUERY: {english_query}\n\n"
                    "Please provide a clear, analyst-grade financial answer grounded in the context above."
                ),
            },
        ]

        enhanced_answer = await llm.generate(enhanced_messages)
        return {"english_answer": enhanced_answer}

    async def _back_translate_node(self, state: RAGGraphState) -> Dict[str, Any]:
        detected_lang = state.get("detected_language", "en")
        english_answer = state.get("english_answer", "")
        if detected_lang != "en":
            final_answer = self.multilingual_processor.translate_to_original_language(
                english_answer, detected_lang
            )
        else:
            final_answer = english_answer
        return {"final_answer": final_answer}

    async def invoke(self, query: str) -> Dict[str, Any]:
        final_state = await self.graph.ainvoke({"raw_query": query})
        result = dict(final_state.get("rag_result", {}))
        result["answer"] = final_state.get("final_answer", "")
        if final_state.get("detected_language", "en") != "en":
            result["translated_answer"] = result["answer"]
            result["original_answer_english"] = final_state.get("english_answer", "")

        result["multilingual_info"] = {
            "original_query": final_state.get("raw_query", query),
            "detected_language": final_state.get("detected_language", "en"),
            "language_name": final_state.get("language_name", "English"),
            "english_translations": final_state.get("english_translations", [query]),
            "selected_translation": final_state.get("selected_translation", query),
            "selection_reason": final_state.get("selection_reason", ""),
            "document_scores": final_state.get("document_scores", []),
        }
        return result
