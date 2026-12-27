# market-simulator

## SIMULATE offline stress test

Use fictional ideas only. The mock uses the input as a random seed and
selects canned responses. The board uses fixed examples. All percentages
are synthetic test data and provide no evidence about demand.

In the prepared cloud terminal run

```bash
cd /workspace/market-simulator
source /workspace/.simulate-venv/bin/activate
pytest
python -m simulate_engine.cli idea.json --n 150 --seed 1 --model mock
```

Use a JSON object with a single string field named `idea`. The local
command accepts 1–500 personas. The seed controls the population.
No network calls, accounts, or API keys are involved.

The offline scorer averages word overlap across three phrasings for
each of five intent levels. Ties are excluded and counted as failures.
Intent is the share of usable responses at levels 4 or 5. Each response
has one mock objection. Objections are ranked by frequency. Percentage
pairs are 95% bootstrap intervals from 1,000 resamples within each group.
Small or uniform groups can give identical endpoints. These ranges only
describe variation within the mock sample.

The single-prompt baseline is a fixture for future comparison.
No backtest or advantage over the baseline has been established.
