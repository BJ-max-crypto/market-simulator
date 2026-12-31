# Proposed benchmark for SIMULATE

The question is whether the multi-step engine measures stated interest more closely than one Claude prompt, and whether stronger interest corresponds to better launch outcomes. Freeze both methods, thresholds, exclusions and prompt versions before opening the holdout outcomes.

## Data requested

For each offer supply a random case ID, a dated pre-launch description, audience, price and billing period, existing alternative, acquisition channel and the exact offer shown. Include unsuccessful offers. Use permissioned, de-identified aggregates. Keep outcome records separate from model inputs.

- Customer study. Supply the exact five-point likelihood question and anchors, counts per response option, valid sample size, recruitment method and dates. Aim for 50 or more independent target customers per offer. The primary outcome is the fraction choosing the top two categories.
- Launch study. Supply unique qualified visitors exposed to the offer, unique paying buyers within 30 days, dates, channel and refund rules. Count each person once. Exclude zero-exposure launches and keep zero-sale launches. Record waitlists separately. Compare like channels, offers and purchase cycles.
- Start with ten pilot cases for feasibility only. Use pilot variability to size a separate holdout for 80% power to detect a 10% relative reduction in mean absolute error. Aim for at least 30 independent holdout offers. Keep variants from the same business together. Smaller studies are exploratory.

## Paired comparison

Remove brand names and identifying launch clues. Give both methods the same pre-launch information. Run the frozen production pipeline and a single Sonnet request asking for the expected distribution across the same five purchase-intent anchors and three objections. Use three independent repetitions per method per offer, with one call per baseline repetition. Record model IDs, dates, tokens, cost, latency and failures. No retries chosen by outcome.

For each repetition use the share of valid responses in the top two categories before rounding or interval construction. Use the equivalent sum from the baseline. Never substitute interval midpoints. Average absolute errors across repetitions, then weight each offer equally. Report coverage and separately score missing estimates as maximum error in a sensitivity check. Resample businesses as paired clusters 10,000 times for 95% intervals.

## Decision rules proposed before data collection

- Customer test. Require at least 10% lower mean absolute error than the baseline, a paired 95% interval for the error improvement entirely above zero, and at least 90% usable runs. Require improvement to survive the missing-estimate check. Equal or worse error, inadequate coverage or a smaller gain fails the target. An uncertain positive gain is inconclusive. A perfect baseline leaves no improvement to claim.
- Launch test. Compare the rank order of each method's average interest with actual paid conversion within comparable cohorts using Spearman correlation. Require positive correlation and improvement over the baseline, both with paired 95% intervals above zero. Zero or negative association or no improvement fails. Sparse cohorts, constant outcomes or intervals spanning zero are inconclusive. Stated intent and paid conversion measure different things.
- A missing dataset leaves its test unverified. Require both tests to pass before claiming an advantage across both outcomes. Report failures and uncertainty alongside cost. No accuracy claim from the pilot.
