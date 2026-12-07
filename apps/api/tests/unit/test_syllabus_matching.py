from app.modules.syllabus.matching import match, parse_outline, score


def test_parse_outline_codes_keywords_and_subitems():
    text = """Physics Syllabus
Unit 1: Electrostatics: Coulomb's law, electric field
Unit II - Current Electricity
    - Ohm's law
    - Kirchhoff's rules
Chapter 9. Ray Optics and Optical Instruments
1 Wave Optics
1.1 Huygens principle
"""
    units = parse_outline(text)
    assert [(u.code, u.title) for u in units] == [
        ("Unit 1", "Electrostatics"), ("Unit II", "Current Electricity"),
        ("Chapter 9", "Ray Optics and Optical Instruments"), ("1", "Wave Optics")]
    assert units[0].keywords == ["Coulomb's law", "electric field"]
    assert units[1].keywords == ["Ohm's law", "Kirchhoff's rules"]
    assert units[3].keywords == ["Huygens principle"]


def test_a_plain_bulleted_list_is_all_units():
    assert [u.title for u in parse_outline("- Arrays\n- Linked lists\n- Trees")] == ["Arrays", "Linked lists", "Trees"]


def test_scores_and_best_match():
    assert score("Algorithms", [], "Sorting algorithms") == 1.0
    assert score("Programming and Data Structures", ["arrays"], "Arrays and strings") >= 0.5
    assert score("Databases", [], "Sorting algorithms") == 0.0
    units = [("ds", "Programming and Data Structures", ["arrays"]), ("algo", "Algorithms", ["sorting"]),
             ("os", "Operating System", ["deadlock"])]
    topics = [("t1", "Arrays and strings", ""), ("t2", "Sorting algorithms", ""), ("t3", "Poetry", "")]
    got = match(units, topics)
    assert [t for t, _ in got["ds"]] == ["t1"] and [t for t, _ in got["algo"]] == ["t2"] and got["os"] == []
