from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.prompts import RAG_V1
from app.ai.schemas import RagAnswerDraft
from app.ai.validators import generate_structured
from app.core.errors import NotFoundError
from app.core.security import CurrentUser, ai_rate_limit, get_current_user, get_db
from app.models import Document, Profile, RoadmapTopic
from app.modules.common import get_owned, screen_text
from app.modules.history import store
from app.modules.rag.service import embed_query, hits_context, retrieve
from app.schemas.misc import AskIn, AskOut, CitationOut
from app.services.learner_context import learner_context_lines

router = APIRouter(prefix="/ai", tags=["ai tutor"])


@router.post("/ask", response_model=AskOut, dependencies=[Depends(ai_rate_limit)])
async def ask(body: AskIn, user: CurrentUser = Depends(get_current_user),
              db: AsyncSession = Depends(get_db)) -> AskOut:
    """Answer a question grounded in the learner's documents. Citations only ever point at retrieved chunks;
    when nothing relevant is found the answer says so instead of inventing sources."""
    await screen_text(user, "ask", body.question, body.section)
    # Naming the section steers retrieval to the right pages of the document.
    question = f"{body.question} (About the section “{body.section}”.)" if body.section else body.question
    if body.document_ids:
        owned = set((await db.execute(select(Document.id).where(
            Document.id.in_(body.document_ids), Document.user_id == user.id))).scalars().all())
        if owned != set(body.document_ids):
            raise NotFoundError("One of the selected documents does not exist or access is denied.")
    language = body.language
    topic_line, topic_title = "", None
    if body.topic_id:
        topic = await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")
        topic_title = topic.title
        topic_line = f"Current topic: {topic.title} - {topic.objective}\n"
    if language is None:
        language = (await db.execute(select(Profile.preferred_language).where(Profile.id == user.id))).scalar_one()

    # A short question ("optimize") only means something next to its topic, so the search by meaning gets both.
    query_vec = await embed_query(f"{topic_title}: {question}" if topic_title else question)
    hits = await retrieve(db, user_id=user.id, query=question, query_vec=query_vec,
                          document_ids=body.document_ids or None, top_k=body.top_k)
    profile_lines = "\n".join(await learner_context_lines(db, user.id))
    context = (
        f"{topic_line}"
        f"{profile_lines + chr(10) * 2 if profile_lines else ''}"
        f"Learner question:\n{_q(question)}\n\n"
        f"Retrieved source excerpts ({len(hits)}):\n{hits_context(hits) if hits else '(none found)'}"
    )
    prompt = RAG_V1.render(context=context, language=language)
    gen = await generate_structured(
        prompt, RagAnswerDraft, user_id=user.id, temperature=0.2,
        context={"question": question, "chunks": [{"id": str(h.chunk_id), "content": h.content} for h in hits]},
    )
    by_id = {str(h.chunk_id): h for h in hits}
    citations: list[CitationOut] = []
    seen = set()
    for c in gen.data.citations:
        h = by_id.get(c.chunk_id)
        if h is None or c.chunk_id in seen:  # never surface a citation the model invented
            continue
        seen.add(c.chunk_id)
        citations.append(CitationOut(
            document_id=h.document_id, document_title=h.document_title, chunk_id=h.chunk_id,
            page_number=h.page_number, page_unit=h.page_unit, section=h.section,
            snippet=(c.quote if c.quote and c.quote in h.content else h.content[:280]), url=h.deep_link,
        ))
    grounded = gen.data.grounded and bool(citations)
    coverage = gen.data.coverage_note
    if gen.data.grounded and not citations:
        coverage = coverage or "We couldn't match this answer to a passage in your material, so treat it as a " \
                               "general explanation."
    out = AskOut(
        answer=gen.data.answer, grounded=grounded, citations=citations,
        general_explanation=gen.data.general_explanation, coverage_note=coverage,
        follow_up_questions=gen.data.follow_up_questions,
        documents_searched=sorted({h.document_id for h in hits}, key=str),
    )
    # Account deletion locks the profile row before it clears the history, so holding a share of that lock while saving
    # means a question answered during a deletion is either cleared with the rest or not saved at all.
    if store.enabled() and await db.scalar(
            select(Profile.id).where(Profile.id == user.id).with_for_update(read=True, key_share=True)):
        out.history_id = await store.save(
            user.id, question=body.question, answer=out.model_dump(mode="json", exclude={"history_id"}),
            embedding=query_vec, topic_id=body.topic_id, topic_title=topic_title, section=body.section)
    return out


def _q(text: str) -> str:
    from app.ai.prompts import untrusted_block

    return untrusted_block("learner_question", text)
