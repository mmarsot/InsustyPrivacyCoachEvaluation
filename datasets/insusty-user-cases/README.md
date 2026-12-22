# insusty-user-cases: passwords and phone numbers the way people type them

A detbench suite next to [insusty-builtin](../insusty-builtin/README.md): the
same schema, scorer (`builtin-spans`), labels and runner, its own 88 prompts.
It exists so the built-in headline (316 prompts) stays comparable while this
suite grows: nothing here is counted in it, and the label maps of the dataset
adapters are copies of insusty-builtin's (no label was added or remapped).

What it holds: passwords and phone numbers written into a sentence (typos,
casual and mixed FR/EN phrasing, quotes, apposition, abbreviations such as
`pw`, `mdp`, `tel`), and hard negatives that sit close to them ("password
manager", hash and cipher names, code arguments, placeholders, masked values,
the English adjective "handy", build numbers after "call").

| Part | Prompts | Where the wording comes from |
| --- | ---: | --- |
| Drafted in the detection loop | 12 | hand-written for InsustyPromptCoach [PR 195](https://github.com/mmarsot/InsustyPromptCoach/pull/195) (passwords in prose) and [PR 194](https://github.com/mmarsot/InsustyPromptCoach/pull/194) (phone numbers after loose verbs), copied unchanged |
| Nemotron-PII | 22 (14 passwords, 8 phone numbers) | one sentence each from the test split |
| Gretel finance | 3 (1 password EN, 1 password FR, 1 phone FR) | one sentence each from the English and French test files |
| Hand-written here | 51 (25 hard negatives) | no licensed source has typos, casual or mixed-language phrasing, so these are marked `src_handwritten` |

Every line of `cases/<lang>.jsonl` carries a `source` field (the dataset,
revision and record, or "hand-written ...") and a `src_*` tag (`src_loop`,
`src_nemotron`, `src_gretel`, `src_handwritten`). Other tags name the
phenomenon: `prose_password`, `loose_verb_phone`, `typo`, `casual`,
`mixed_lang`, `quoted`, `apposition`, `abbreviation`, `two_values`,
`dictionary_word`, `hard_negative`, `hash_name`, `password_manager`,
`code_argument`, `handy_adjective`.

## Sources and licences

| Source | Licence | Used as |
| --- | --- | --- |
| [Nemotron-PII](https://huggingface.co/datasets/nvidia/Nemotron-PII) (NVIDIA), revision `b70ffaf` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode), attribution: NVIDIA Corporation | 22 sentences, kept as written, the sensitive value replaced by a placeholder in the template (so the prompt text is the original sentence) |
| [Gretel synthetic PII finance multilingual](https://huggingface.co/datasets/gretelai/synthetic_pii_finance_multilingual), revision `7b844d1` | [Apache-2.0](../../LICENSES/Apache-2.0.txt) | 3 sentences, same treatment |

Both are synthetic datasets, so the passwords and numbers in those sentences
are generated, not real. The notice, with what was changed, is in
[`LICENSES/THIRD-PARTY.md`](../../LICENSES/THIRD-PARTY.md). The hand-written
values are made up for this suite (UK `07700 900xxx` and `020 7946 0xxx`
drama ranges, US `555-01xx`, passwords that are plain invented words). The
rest follows the dataset rules in the repository: no real credential, and
no secret-looking prefix left raw (`--defang-dataset`).

## Run it

```bash
npm run detbench -- --dataset insusty-user-cases --validate              # check the cases
npm run bench -- --module insusty-privacy --dataset insusty-user-cases   # one grid cell, seconds
npm run bench -- --module presidio --dataset insusty-user-cases          # the baseline
npm run detbench -- --dataset insusty-user-cases --ref main --compare <branch> --gate   # a detector change
```

Runs write `results/runs/detbench/<ref>-<sha>-user-cases/` and appear in the
dashboard Grid under this dataset. The seeded perturbations of insusty-builtin
apply on top of the base prompts (the headline numbers are the base prompts;
the report lists the perturbed ones separately).

## Adding a case

Same format as insusty-builtin (`{{key}}` placeholders, one item per
sensitive value, decoys for hard negatives, `<lang>-<nnn>` ids) plus the
`source` field. A case sampled from a dataset names the dataset, revision
and record and must come from a licence that allows redistribution (add it to
the table above and to `LICENSES/THIRD-PARTY.md`); a case written here says
so. Keep the label maps as they are: a new label is a contract change, not a
case.

## Results

Extension `main` at
[`7170212`](https://github.com/mmarsot/InsustyPromptCoach/commit/7170212a78ba7b06dbdfbf6ddb12b1cfa9015b2a)
(2026-12-22, version 0.2.0, with the password-in-prose fix of PR 195) and
Presidio 2.2.364, on the same 88 base prompts and with the same measures as
the first numbers below:

| | Insusty `default` | Insusty `all` | Presidio |
| --- | ---: | ---: | ---: |
| Items redacted, all 65 | 48 (74%) | 49 (75%) | SECRET not supported |
| Passwords and secrets (45) | 31 (69%) | 31 (69%) | not supported |
| Phone numbers (20) | 17 (85%) | 18 (90%) | 20 (100%) |
| Precision / F1 | 100% / 85% | 100% / 86% | 56% / 71% |
| Hard negatives with a false alarm (of 25) | 0 | 0 | 4 |

### First numbers

Extension `main` at
[`90470a3`](https://github.com/mmarsot/InsustyPromptCoach/commit/90470a311ad9b0687e5ed27a4481be8dd158fe58)
(2026-12-14: includes the phone fix of PR 194, not the password-in-prose fix
of PR 195, still open) and Presidio 2.2.364, rule-based detection, no model;
the 88 base prompts (65 items, 25 hard negatives), 2026-12-14. Items redacted
(share of items replaced, any category), precision and F1 are the report's
overlap numbers.

| | Insusty `default` | Insusty `all` | Presidio |
| --- | ---: | ---: | ---: |
| Items redacted, all 65 | 32 (49%) | 33 (51%) | SECRET not supported |
| Passwords and secrets (45) | 15 (33%) | 15 (33%) | not supported |
| Phone numbers (20) | 17 (85%) | 18 (90%) | 20 (100%) |
| Precision / F1 | 100% / 66% | 100% / 67% | 56% / 71% |
| Hard negatives with a false alarm (of 25) | 0 | 0 | 4 |

Most passwords in prose (`Your password, X, ...`, `the password for the
shared drive is X`, `set the admin password to X`) were missed on `main`
at `90470a3`, which the fix for them was measured against. Phone numbers that
were missed then: after `dialing`, `ping me on`, `txt me`.
