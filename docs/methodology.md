# Metodologi Perhitungan IKM — STATUS: MENUNGGU DOKUMEN REGULASI

> **This file intentionally contains NO official constants yet.**
> Official scores, multipliers, category bounds and the nine-element definition must come from
> verified regulation documents supplied by the institution. Nothing here is invented.

## 1. What is verified so far

| Item                                                        | Status                     | Source                                   |
| ----------------------------------------------------------- | -------------------------- | ---------------------------------------- |
| PermenPANRB No. 15 Tahun 2014 — _Pedoman Standar Pelayanan_ | Exists, status **Berlaku** | peraturan.go.id (retrieved via webfetch) |
| Nine-element SKM instrument definition                      | **NOT YET VERIFIED**       | pending official document                |
| Scoring rules / answer scale                                | **NOT YET VERIFIED**       | pending official document                |
| Element weighting                                           | **NOT YET VERIFIED**       | pending official document                |
| Conversion multiplier (e.g. 25)                             | **NOT YET VERIFIED**       | pending official document                |
| Satisfaction category boundaries (A/B/C/D)                  | **NOT YET VERIFIED**       | pending official document                |

Reference found on this machine (`~/Documents/skmkemenag`, Laravel app, **not part of this repo**)
uses multiplier 25 and bounds 88.31 / 76.61 / 65.00 / 25.00 — recorded here as _unverified
cross-reference only_, **not** as an implementation source.

## 2. Current questionnaire (from inspected workbook)

Four satisfaction questions + one free-text feedback, collected for PTSP services:

| #   | Original wording (verbatim)                                                                          | Wording direction                                                      | Observed answers                         |
| --- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------- |
| Q1  | `Apakah Bapak/ibu Puas Terhadap Layanan PTSP Man 1 Palembang ?`                                      | positive                                                               | Sangat Puas 83 · Puas 48 · Tidak Puas 1  |
| Q2  | `Apakah kebersihan, keindahan dan kerapian ruang PTSP MAN 1 Palembang sudah representative (nyaman)` | positive                                                               | Sangat Puas 82 · Puas 49 · Tidak Puas 1  |
| Q3  | `Apakah Pelayanan PTSP Man 1 Palembang Berbelit-Belit ?`                                             | **negative (explicitly flagged, scoring direction NOT yet validated)** | Sangat Puas 73 · Puas 45 · Tidak Puas 14 |
| Q4  | `Apakah PTSP MAN 1 Palembang sudah  memberikan pelayanan yang prima?` (double space preserved)       | positive                                                               | Sangat Puas 80 · Puas 51 · Tidak Puas 1  |
| Q5  | `Saran dan masukan`                                                                                  | free text                                                              | 132 responses, 1–359 chars               |

**This is NOT a validated nine-element instrument.** The dashboard must therefore show:

1. `IKM Resmi` — only when a `calculation_configuration` with `kind=OFFICIAL_IKM` and
   `status=VALIDATED|OFFICIAL` exists for the period, **and** the period's questionnaire passes
   the eligibility check. Otherwise: _"IKM resmi belum tersedia — instrumen belum divalidasi"_.
2. `Indeks Kepuasan Internal` — internal descriptive composite, clearly labelled _non-resmi_.
3. `Persentase Kepuasan (Deskriptif)` — plain percentages of answer distribution.

The three must never be visually interchangeable.

## 3. Planned implementation (code exists only after §1 is filled)

`apps/api/src/modules/calculations/` — pure, unit-tested functions:

```
resolveScore(option, direction)      → effective score (direction applied)
aggregatePerQuestion(answers)        → mean score per question (missing-answer policy applied)
aggregatePerElement(...)             → weighted element means
computeDescriptive(...)              → counts, percentages, averages
computeInternalIndex(...)            → internal composite (config-driven, labelled non-official)
computeOfficialIkm(config, data)     → ONLY runs with a VALIDATED config + eligibility pass
classifyGrade(value, bounds)         → category from config, never hardcoded
```

Every result is persisted to `calculation_results` with its `configuration_id`, so historical
values remain reproducible even after the methodology or questionnaire changes.

## 4. Required documents (please place in `docs/regulations/`)

1. PermenPANRB No. 15 Tahun 2014 (PDF) — Pedoman Standar Pelayanan.
2. The official SKM/IKM technical guidance containing the **nine elements** and the
   questionnaire instrument (e.g. the Pedoman Pelaksanaan Survei Kepuasan Masyarakat /
   Indeks Kepuasan Masyarakat Masyarakat guidelines from KemenPANRB or Kemenag).
3. Any Kemenag-specific circular (SE/SK Kakanwil) that applies the method to madrasah.

Once supplied, this document will list: element names, scale, scoring rule, direction handling,
weights, multiplier, formula, category bounds, and the exact citation — each with a page/section
reference — before any official IKM code is written.
