import pytest
from simulate_engine.demo import aggregate, classify, generate


def test_consensus():
    assert classify(["buy", "commit", "buy"]) == 4
    assert classify(["buy", "refuse", "unsure"]) is None
    assert classify(["unknown"] * 3) is None


def test_grouping():
    report = aggregate([("Teams", 4, "Trust"), ("Teams", 5, "Trust"),
                        ("Individuals", 1, "Price")])
    assert report["segments"]["Teams"]["intent_pct"] is None
    assert report["segments"]["Individuals"]["intent_pct"] is None
    assert report["objections"] == []
    assert report["failed_responses"] == 17
    with pytest.raises(ValueError):
        aggregate([])


def test_two_stage_report():
    calls = []

    def ask(model, task, data):
        calls.append(model)
        if "profiles" in data:
            assert len(data["profiles"]) == 20
            return {"0": "Would buy", "1": "Maybe", "unknown": "discard"}
        assert "unknown" not in data["texts"]
        assert len(data["references"]) == 3
        return {"rows": [{"id": "0", "labels": ["buy"] * 3, "topic": "Trust"}],
                "board": {"finance": "Hold", "operations": "Wait", "dissent": "Pilot"}}

    report = generate("Sample", ask)
    assert len(set(calls)) == 2
    assert report["failed_responses"] == 19
    assert report["overall"]["intent_pct"] is None
    assert report["board_fixture"]["dissent"] == "Pilot"


def test_parse_output():
    from simulate_engine.demo import parse_output
    assert parse_output('```json\n{"id":1}\n```') == {"id": 1}
    assert parse_output('{"id":1}') == {"id": 1}
    with pytest.raises(ValueError):
        parse_output('extra prose {"id":1}')


def test_evidence_thresholds():
    rows = [("Teams", 5 if i % 2 else 1, "Price" if i % 2 else "Trust") for i in range(10)]
    rows += [("Individuals", 1, "Trust")] * 5
    weak = aggregate(rows[:-1])
    assert weak["overall"]["intent_pct"] is None
    assert weak["segments"]["Teams"]["intent_pct"] is None
    report = aggregate(rows)
    assert report["overall"]["intent_pct"]
    assert report["segments"]["Teams"]["intent_pct"]
    assert report["segments"]["Individuals"]["intent_pct"] is None
    assert report["objections"][0]["topic"] == "Trust"
    unanimous = aggregate([("Teams", 5, "Price")] * 20)
    assert unanimous["overall"]["intent_pct"] is None
    assert unanimous["objections"][0]["pct"] is None
