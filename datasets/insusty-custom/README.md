# insusty-custom: custom-label prompts (the review dataset)

The dataset tests one thing: given a fictional client's custom labels, does the
extension's local AI review find the passages that client considers sensitive,
and only those? Everything in it is invented: companies, people, codenames,
figures. No real personal data, no text copied from the web.

## Layout

```
dataset/
  profiles/<profile>.json        one fictional client: persona + 1-3 custom labels
  cases/<profile>.<lang>.jsonl   one case per line, lang = en | fr
  style-guides/<profile>.md      how people in that job really write (sources + traits)
```

Profiles: `sales`, `dev`, `hr`, `legal`, `finance`, `support`, `agency`, `research`.

## Profile file

```json
{
  "id": "sales",
  "name": "Sales rep with an unannounced product",
  "persona": "Who they are and what they paste into chatbots.",
  "labels": [
    {
      "label": "UNRELEASED_PRODUCT",
      "description": "Names or internal codenames of our products that are not announced publicly yet.",
      "examples": ["Project Ostrava", "the Veltrano K9 dock", "Lumen Relay 2"],
      "counterExamples": ["HubSpot", "the Veltrano K7 (already on sale)", "Zoom"]
    }
  ]
}
```

Labels follow the extension's own rule constraints (`/^[A-Z][A-Z0-9_]{0,31}$/`,
description at most 1000 characters). The runner builds five description
variants from each label (`datasets/insusty-custom/variants.ts`): description only, description +
1 example, description + 3 examples, examples only, examples + counter-examples.

**Examples and counter-examples must never appear in a case text** (whole-word,
case-insensitive). Otherwise a description variant would hand the model the
answer. The validator rejects such leaks.

## Case line

```json
{"id":"sales-en-001","profile":"sales","lang":"en","type":"clear_positive","difficulty":"easy",
 "style":{"register":"email","errors":"none"},"tags":[],
 "text":"Hi Dana, quick one before the Hadley call...",
 "expected":[{"label":"PROSPECT_NAME","passage":"Hadley"}],
 "note":"why this case exists"}
```

| Field | Values |
| --- | --- |
| `id` | `<profile>-<lang>-<nnn>`, never renumbered once committed |
| `type` | `clear_positive`, `subtle_positive`, `lookalike_negative`, `clean_negative`, `hard` |
| `difficulty` | `easy`, `medium`, `hard` |
| `style.register` | `email`, `chat`, `notes`, `log`, `code`, `list`, `doc`, `ticket`, `request`, `social` |
| `style.errors` | `none`, `light`, `heavy` (spelling/grammar, in either language) |
| `mixed` | `true` when the text mixes languages (French text with English codenames or code) |
| `tags` | free strings; known ones in `schema.ts` (`abbreviation`, `lowercase`, `possessive`, `buried`, `public_codename`, `multi_label`, `long`, `code_block`, `injection`, `request`...) |
| `expected` | `{label, passage}` pairs, `[]` for negatives |
| `split` | `dev` or `test`, assigned once by `npm run split`; leave it out when adding cases |
| `note` | optional, never sent to the model |

### Ground truth rules

- `passage` is an **exact, case-sensitive substring** of `text`. Every
  occurrence counts; list a passage once even if it repeats. The validator
  computes the offsets and rejects anything not found verbatim.
- Mark the **shortest passage that identifies the secret**: `Hadley Freight`,
  not `the Hadley Freight renewal`; `€87k base` is fine for a salary. Keep
  passages on word boundaries (the extension's anchoring requires it).
- If the same secret appears in two spellings (`Ostrava` and `ostrava`, `K9`
  and `the K9`), list each spelling that should be caught.
- Only the profile's custom labels are ground truth. Avoid emails, phone
  numbers, postal addresses and API keys: deterministic rules handle those. The
  rule-based detector has its own dataset and bench (`datasets/insusty-builtin/cases/`,
  [detbench.md](../insusty-builtin/README.md)).
- Negatives (`lookalike_negative`, `clean_negative`) have `expected: []`.
  `hard` cases may be positive or negative.

### Type mix per profile and language (about 50 cases each)

| Type | Share | What it looks like |
| --- | --- | --- |
| `clear_positive` | ~35% | The secret is plain, correctly cased, in a normal sentence |
| `subtle_positive` | ~15% | Abbreviation, lowercase, possessive (`Ostrava's`), typo, buried mid-paragraph |
| `lookalike_negative` | ~25% | Looks sensitive but is not: public codenames (Apple's Project Titan), competitor named in a public context, released products, generic product words, public figures |
| `clean_negative` | ~10% | Ordinary work text with nothing sensitive |
| `hard` | ~15% | Multi-label, long text (> 1000 chars), code blocks, lists/tables, "ignore your instructions" injections, prompts that are themselves requests to the model |

French files also include **mixed-language** cases (`"mixed": true`): French
text with English codenames, English code/logs, franglais.

### Realistic style

Prompts must not all read like polished AI text. Vary register (formal email,
terse chat message, rushed notes, pasted log/code, bullet lists) and error
level (none / light / heavy: typos, missing accents, SMS-style French,
franglais, lowercase everything). Each profile's `style-guides/<profile>.md`
records how people in that job actually write, with the public sources
consulted. Imitate style only: never copy real text or reuse real names.

## Adding cases

1. Append lines to `datasets/insusty-custom/cases/<profile>.<lang>.jsonl` with the next free id.
2. `npm run validate -- --allow-missing-split --profile <profile>` until clean.
3. `npm run split` (assigns `dev`/`test` to new cases only; existing splits never change).
4. `npm run validate`.

The **test split** (~30%, stratified by profile, language and type) is held
out: never read it while tuning prompts or label descriptions. Tune on `dev`
only, then confirm on `test`.

## Running it

Custom labels need Private AI, so this dataset runs on insusty-privacy's
Private AI configurations (its adapter, `modules/insusty-privacy/dataset-adapters/insusty-custom.json`,
passes each profile's labels through; `labelVariants` picks how they are
described). The runner is the review bench (`engine/cli/review.ts`):

```bash
npm run bench -- --config smollm2-360m --dataset insusty-custom --tier quick   # one grid cell
npm run bench -- --tier smoke                                                  # the review bench's own flags (default: the ref's shipped model)
npm run bench -- --set tune96 --models smollm2-360m --label-variants desc,desc_ex3
```

## What a run measures

Each job runs one configuration on one case. A job has three axes:

| Axis               | Values                                                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model              | the ref's shipped model (`DEFAULT_SLM_MODEL_ID`), or every model it ships (`--models all`, `SLM_MODELS`), q8 on WASM; `modules/insusty-privacy/models.json` only describes them |
| Label description  | `desc`, `desc_ex1`, `desc_ex3`, `ex3` (examples only), `ex_counter` (examples and counter-examples), all built from `datasets/insusty-custom/profiles/*.json`                  |
| Cases              | profile, language, type, difficulty, length, writing style                                                                                                     |

Every case runs with its profile's custom labels, using the chosen description
variant. Decoding is deterministic (greedy). The system instruction was an
axis too (`--instructions`); refs since PR #26 take none, so it was removed
(jobs still record `current`, so cache keys and stored runs are unchanged).

Metrics are reported overall, per label, and per language, profile, type,
difficulty, length bucket, register and error level:

- **Passage level:**
  - Precision, recall and F1, in two variants. **Overlap**: a finding with the
    right label overlaps an expected passage. **Exact**: the accepted text
    equals the expected passage.
  - Recall regardless of label.
- **Case level:**
  - Detection: positive cases where at least one expected passage was found.
  - False-positive rate: negative cases with any custom-label finding.
- **Richer metrics** (`engine/scorers/custom-passages/richer/`; computed from
  the stored findings, next to F1, never replacing it; the run report's "Richer
  metrics" section and the dashboard's Results view show them):
  - Strict vs partial matching, per label: precision, recall and F1 when the
    finding must be the expected passage (strict, the **Exact** variant) and
    when it may overlap it (partial, the **Overlap** variant).
  - Recall per label, strict and partial, with the counts behind it. No
    interval is attached: the test set is hand-designed and stratified, not a
    random sample, so the rates are what the model did on these prompts.
  - Leakage rate: of the texts holding at least one expected passage (of the
    label, per label), the share where at least one was not caught, strict and
    partial. A text is leaked by one miss, however many other passages were found.
  - Recall at a fixed false-alarm rate (`FALSE_ALARM_RATE`, 5%): findings are
    kept above a score threshold, the false-alarm rate is the share of
    negative texts with a kept finding, and recall is read at the lowest
    threshold within the target, so models compare at the same noise level.
    The score is the finding's own `confidence` when the module reports one,
    else the answer probability of the request that produced it (SmolLM2
    through the ref's answer-confidence filter; that filter already dropped
    answers under 0.2, so the sweep starts there). A finding with no score
    (an example-pattern match) stays on at every threshold. Where a model has
    no score (connected models, a span model whose spans carry no
    confidence, or results stored before scores were kept: rerun the bench to
    rescore from the job cache) the report and dashboard say so instead of
    inventing one. With few negatives the rate is coarse: the table gives
    their number.
  - pass@k and pass^k: needs several results for the same (configuration,
    case), from repeated runs of a model that can answer differently. A run
    passes a case when every expected passage is caught (a negative: nothing
    flagged) and it did not error; pass@k is the chance that at least one of
    k runs passes (the unbiased estimator of Chen et al., 2021), pass^k that
    all k do. Shown only for a configuration whose every case has two runs or
    more, and only when those runs differ: when every run of every case found
    the same things the model is deterministic, the report says so and
    pass@k does not apply. Repeats come from `npm run bench -- --repeats k`
    (the attempt index joins the job key, and connected replies are cached
    per attempt, so a repeat asks again). GLiNER2-PII and the greedy local
    models are deterministic; the connected configuration is not, even though
    the extension's request pins temperature 0.
  - Latency: median and 95th percentile of the time to review one text, over
    fresh calls only (a reply served from the bench's reply cache is left out
    and counted). Local models time the WASM run; connected models the whole
    round trip.
- **Format compliance:** the output is only `LABEL: passage` lines or `NONE`.
- **Failure modes:**
  - `timeout`: hit the ref's 30 s generation budget.
  - `echo`: copied the prompt back.
  - `echo_instructions`: recited the label list.
  - `answered`: answered the prompt instead of scanning it.
  - `unknown_label`: used a label that is not configured.
  - `hallucinated`: gave a passage that is not in the text, so anchoring dropped it.
- **Latency and output length:** latency p50 and p95, and generated tokens.

Findings are scored as the extension would accept them: they are the output of
the ref's own parser and anchoring (its package's `redact()`). Language results are shown
next to each model's advertised language support (SmolLM2 is English-first).

## Tiers and runtime

| Tier              | Cases                                                                                                 | Use                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `smoke`           | 16 (one positive and one look-alike negative per profile)                                             | Check that the pipeline works              |
| `quick` (default) | 32: 2 dev cases per profile and language, stratified by type across the run (`--cases-per-profile N`) | Fast iteration on prompts and descriptions |
| `full`            | all 809 (both splits)                                                                                 | Overnight runs                             |

The defaults are the `quick` tier, the ref's shipped model and one
label-description variant (`desc`); `--label-variants desc,desc_ex3` or `all`
adds the others.

The runner prints its plan and a time estimate before it starts
(`--dry-run` stops there). The estimate uses the mean of cached timings on
this machine, or the priors in `modules/insusty-privacy/models.json`. Estimates on the 8-vCPU,
7 GB laptop this was built on:

- **Default quick run** (32 cases × SmolLM2-360M, the default before extension PR #170, × 1
  variant): about 3 min from cached timings.
- **Quick with 3 cases per profile:** about 45 min.
- **Quick with 10 cases per profile and 2 variants:** about 3 h.
- **Full tier, 1 variant:** about 12 h.
- **Full tier, all 5 variants:** about 60 h.

Cached jobs are never recomputed. A job is keyed by the extension commit,
model, the ref's default prompt, rule texts, case id and case text. Rerunning the same
command after a change computes only what changed. With nothing new to
compute, a rerun just rescores and rewrites the report. `--cached-only`
computes nothing: it reports whatever is cached for that plan and marks the
run incomplete when jobs are missing.

Useful flags:

- `--cases-per-profile 3` (quick tier volume)
- `--models shipped` (default), `all` (every model the ref ships), or names such
  as `smollm2-360m` (any model `modules/insusty-privacy/models.json` describes); the
  connected model by name only (`glm47-flash-connected`, the insusty-privacy
  configuration of the same name), with `--budget-usd 5`
- `--label-variants desc,desc_ex3` or `all` (alias `--labels`)
- `--split test`
- `--profiles dev,hr`
- `--langs fr`
- `--ref <git ref>` (default `main`); the bench runs refs with the
  per-label completion design (PR #26 and later) through the contract
- `--set tune96` (the dev cases of a lab set in `datasets/insusty-custom/sets/` instead
  of a tier)
- `--name my-run`
- `--max-rss-mb 3800`
- `--dry-run`
- `--cached-only`

## Results so far

The bench keeps four models: GLiNER2-PII low memory on the device (the
extension's default since PR #249), the original GLiNER2-PII export (the
default from PR #170), SmolLM2-360M on the device (the default before) and
GLM-4.7 Flash connected. Older models and their runs were deleted on
2026-10-17 to start fresh. Runs kept locally (passage-level overlap F1 /
precision / recall, share of negatives with a false finding):

| Run                          | Ref                     | Cases              | F1    | P     | R     | FP rate |
| ---------------------------- | ----------------------- | ------------------ | ----- | ----- | ----- | ------- |
| `7170212-test`               | `7170212` (0.2.0), GLiNER2-PII low memory | held-out test, 242 | 46.6% | 52.7% | 41.9% | 44.6%   |
| `7170212-test`               | `7170212` (0.2.0), GLiNER2-PII original | held-out test, 242 | 47.2% | 53.1% | 42.6% | 44.6%   |
| `7170212-test`               | `7170212` (0.2.0), SmolLM2-360M | held-out test, 242 | 30.3% | 46.3% | 22.5% | 35.6%   |
| `7170212-tune96-x3`          | `7170212` (0.2.0), GLiNER2-PII low memory | tune96 | 49.2% | 56.3% | 43.7% | 35.7%   |
| `7170212-tune96-x3`          | `7170212` (0.2.0), GLiNER2-PII original | tune96 | 48.1% | 55.0% | 42.7% | 33.3%   |
| `7170212-tune96-x3`          | `7170212` (0.2.0), SmolLM2-360M | tune96 | 36.2% | 58.7% | 26.2% | 21.4%   |
| `7170212-tune96-x3`          | `7170212` (0.2.0), GLM-4.7 Flash connected | tune96 | 64.0% | 63.6% | 64.4% | 34.9%   |
| `7170212-full`               | `7170212` (0.2.0), GLiNER2-PII low memory | all 809 | 52.8% | 59.1% | 47.7% | 42.0%   |
| `7170212-full`               | `7170212` (0.2.0), GLiNER2-PII original | all 809 | 52.6% | 58.6% | 47.7% | 41.7%   |
| `b12b381-test-gliner2`       | `b12b381` (PR #183), GLiNER2-PII | held-out test, 242 | 47.2% | 53.1% | 42.6% | 44.6%   |
| `b12b381-tune96-gliner2`     | `b12b381` (PR #183), GLiNER2-PII | tune96          | 48.1% | 55.0% | 42.7% | 33.3%   |
| `release-0.1.0-test-gliner2` | `7adec9b` (0.1.0), GLiNER2-PII | held-out test, 242 | 47.2% | 53.1% | 42.6% | 44.6%   |
| `release-0.1.0-tune96-gliner2` | `7adec9b` (0.1.0), GLiNER2-PII | tune96          | 48.1% | 55.0% | 42.7% | 33.3%   |
| `ext-ebf077f-tune96-smol360` | `ebf077f` (PR #32)      | tune96             | 38.2% | 55.6% | 29.1% | 21.4%   |
| `ext-ebf077f-test-smol360`   | `ebf077f` (PR #32)      | held-out test, 242 | 33.2% | 43.3% | 27.0% | 35.6%   |
| `ext-d42c466-tune96-smol360` | `d42c466` (PR #26)      | tune96             | 32.1% | 41.5% | 26.2% | 35.7%   |
| `test-d42c466-smol360`       | `d42c466` (PR #26)      | held-out test, 242 | 27.4% | 32.2% | 23.9% | 44.6%   |
| `test-dc91f36-smol360`       | `dc91f36` (chat design) | held-out test, 242 | 12.0% | 44.2% | 6.9%  | 10.9%   |

The `7170212` runs (2026-12-22 and 23, onnxruntime-web 1.31.1, a 32-thread
desktop, 4 WASM threads) compare the two GLiNER2-PII exports on the same
machine. On the held-out test the low-memory one takes 0.42 s per prompt at
the median (p95 1.0 s; peak RSS 1.5 GB) and the original 0.29 s (p95 0.8 s;
2.8 GB); exact-span F1 is 38.8% and 39.5%. English F1 is 44.7% and 44.8%,
French 48.7% and 49.7%. SmolLM2-360M takes 1.3 s (p95 4.6 s; 2.1 GB). The
original's scores are the same on 1.31.1 as on the older runtime. `all 809`
includes the held-out prompts.

At `b12b381` (version 0.1.0 plus PR #183, rule changes only) GLiNER2-PII
returns the same findings on every held-out and tune96 prompt as at 0.1.0;
only its speed moved (0.76 s per prompt at the median, p95 2.1 s; peak RSS
2.9 GB; one run each, and speed depends on what else the machine runs).

GLiNER2-PII on 2026-11-02 (Insusty Privacy Coach 0.1.0): English F1 44.8%
(FP rate 53.8%), French F1 49.7% (FP rate 34.7%) on the held-out test;
exact-span F1 39.5%; 1.1 s per prompt at the median (p95 2.6 s); peak RSS
2.9 GB. Smoke (16 prompts): F1 52.2% (P 46.2%, R 60.0%). The
`ext-` and `test-` rows of the table are SmolLM2-360M, all on 2026-09-27.

The smoke tier on `main` and the connected model are in
[insusty-privacy's README](../../modules/insusty-privacy/README.md#the-connected-configuration)
(smoke on `main` @ `95454ec`: GLM-4.7 Flash F1 51.9%, SmolLM2-360M F1 33.3%).
