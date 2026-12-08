from app.modules.study_notes.outline import MAX_SECTIONS, SOURCE_CHAR_CAP, ChunkRef, build_outline, section_source


def test_outline_follows_headings_and_keeps_pages():
    chunks = [ChunkRef(i, 1 + i // 2, "Gears" if i < 6 else "Belt drives", 200) for i in range(12)]
    out = build_outline(chunks)
    assert [o["title"] for o in out] == ["Gears", "Belt drives"]
    assert out[0]["chunk_from"] == 0 and out[0]["chunk_to"] == 5 and out[1]["chunk_from"] == 6
    assert (out[0]["first_page"], out[0]["last_page"]) == (1, 3)
    assert not out[0]["auto_title"]


def test_outline_without_headings_is_even_and_capped():
    chunks = [ChunkRef(i, i + 1, None, 500) for i in range(200)]
    out = build_outline(chunks)
    assert len(out) <= MAX_SECTIONS
    assert out[0]["title"] == "Part 1" and out[0]["auto_title"]
    assert out[-1]["chunk_to"] == 199
    covered = [i for o in out for i in range(o["chunk_from"], o["chunk_to"] + 1)]
    assert covered == list(range(200))  # every chunk in exactly one section, in order


def test_long_heading_splits_into_numbered_parts_and_tiny_tail_merges():
    chunks = [ChunkRef(i, None, "Couplings", 500) for i in range(6)] + [ChunkRef(6, None, "Couplings", 50)]
    out = build_outline(chunks)
    assert [o["title"] for o in out] == ["Couplings", "Couplings (part 2)"]
    assert out[-1]["chunk_to"] == 6 and out[0]["first_page"] is None


def test_empty_document_and_source_markers():
    assert build_outline([]) == []
    text = section_source([(3, "a"), (3, "b"), (4, "c")], mark_pages=True)
    assert text == "[p.3]\n\na\n\nb\n\n[p.4]\n\nc"
    assert "[p." not in section_source([(3, "a")], mark_pages=False)
    assert len(section_source([(1, "x" * (SOURCE_CHAR_CAP + 50))], mark_pages=False)) < SOURCE_CHAR_CAP + 40
