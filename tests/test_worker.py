import pytest
from simulate_engine.worker import process_next


@pytest.mark.parametrize("failure", [True, False])
def test_private_worker(failure):
    calls = []

    def rpc(name, **args):
        calls.append((name, args))
        if name == "claim_claude":
            return {"id": "job", "lease": "ticket", "idea": "Calendar"}
        return True

    def generate(idea, usage):
        assert idea == "Calendar"
        usage.tokens = 42
        usage.cost = 0.01
        if failure:
            raise TimeoutError()
        return {"badge": "EXPERIMENTAL"}

    assert process_next(rpc, generate) == ("failed" if failure else "completed")
    assert calls[1] == ("finish_claude", {
        "job_id": "job", "lease": "ticket", "token_count": 42, "cost_usd": 0.01,
        "result": None if failure else {"badge": "EXPERIMENTAL"},
    })
