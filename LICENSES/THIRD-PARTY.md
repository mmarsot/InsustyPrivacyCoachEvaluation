# Third-party text in this repository

Almost everything in this repository is written here (see the README's
"Licences"). The exceptions are the sentences below, kept in
`datasets/insusty-user-cases/cases/*.jsonl` (each line names its source in its
`source` field).

| Source | Licence | What is included | Changes |
| --- | --- | --- | --- |
| Nemotron-PII, NVIDIA Corporation, <https://huggingface.co/datasets/nvidia/Nemotron-PII>, revision `b70ffaf5ff39e079776134c5bf4381f00a9fd1ed` | CC BY 4.0, <https://creativecommons.org/licenses/by/4.0/legalcode> | 22 sentences (passwords and phone numbers in prose) | one sentence cut from a longer record; the sensitive value replaced by a `{{placeholder}}` in the template and stored beside it as the expected item |
| Gretel synthetic PII finance multilingual, Gretel Labs, <https://huggingface.co/datasets/gretelai/synthetic_pii_finance_multilingual>, revision `7b844d16738527a04264f50214cb426a4cea0897` | Apache License 2.0, [`Apache-2.0.txt`](Apache-2.0.txt) | 3 sentences (a password in English, a password and a phone number in French) | same as above |

Both datasets are synthetic: the names, numbers and passwords in them were
generated, and no real person's data is involved.
