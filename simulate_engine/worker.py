"""Private Claude queue consumer. Run from the repository root."""
import json
import os
import time
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from .demo import Messages, generate


def rpc(name, **args):
    url = urlsplit(os.environ["SUPABASE_URL"])
    if url.scheme != "https" or not (url.hostname or "").endswith(".supabase.co"):
        raise ValueError("Invalid database endpoint")
    request = Request(f"https://{url.hostname}/rest/v1/rpc/{name}",
                      json.dumps(args).encode(),
                      {"apikey": os.environ["SUPABASE_SECRET_KEY"],
                       "Content-Type": "application/json"})
    with urlopen(request, timeout=10) as response:
        return json.loads(response.read() or b"null")


def process_next(call=rpc, generator=generate):
    job = call("claim_claude")
    if not job:
        return "idle"
    usage = Messages()
    try:
        result = generator(job["idea"], usage)
    except (OSError, ValueError, KeyError, AttributeError, TypeError, IndexError):
        result = None
    finally:
        print(f"tokens={usage.tokens} estimated_cost_usd={usage.cost:.6f}", flush=True)
    saved = call("finish_claude", job_id=job["id"], lease=job["lease"],
                 result=result, token_count=usage.tokens, cost_usd=usage.cost)
    if not saved:
        return "expired"
    return "completed" if result else "failed"


def main():
    for name in ("ANTHROPIC_API_KEY", "SUPABASE_URL", "SUPABASE_SECRET_KEY"):
        if not os.getenv(name):
            raise SystemExit(f"Missing {name}")
    while True:
        try:
            status = process_next()
            if status == "idle":
                time.sleep(3)
            else:
                print(status, flush=True)
        except (OSError, ValueError, KeyError, TypeError):
            print("Queue unavailable. Check migration and worker configuration.", flush=True)
            time.sleep(15)


if __name__ == "__main__":
    main()
