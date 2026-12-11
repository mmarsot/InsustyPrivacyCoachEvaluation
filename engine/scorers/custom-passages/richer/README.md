# Richer metrics

Metrics for the Private AI review that sit next to the passage-level F1 of
`../aggregate.ts` (they never replace or change it). `index.ts`
(`richerSummaries`) joins one file per metric family into a `RicherSummary`
per configuration; the report (`report-section.ts`, called by
`../report.ts`) and the dashboard (`dashboard/data.ts`) show it.

| File                       | Metric                                                                     |
| -------------------------- | -------------------------------------------------------------------------- |
| `span-matching.ts`         | strict vs partial precision, recall and F1                                 |
| `category-recall.ts`       | recall per category, as the counts the bootstrap resamples                 |
| `leakage.ts`               | share of texts with at least one passage missed                            |
| `bootstrap.ts`, `tally.ts` | 95% confidence interval over the test cases (shared by recall and leakage) |
| `recall-at-false-alarm.ts` | recall when only 5% of harmless texts may be flagged (needs a score)       |
| `pass-k.ts`                | pass@k and pass^k over repeated runs (`--repeats`)                         |
| `latency.ts`               | median and 95th percentile time per text, fresh calls only                 |
| `types.ts`                 | the reported shapes                                                        |

Tests sit beside each file and go through the public functions, with
hand-made cases from `fixtures.ts`.
