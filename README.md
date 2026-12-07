# Meesho Label Sorter

Sort one Meesho shipping-label PDF into a separate PDF for each product. Every output page is copied from the file you uploaded, so barcodes, QR codes, layout, and page size stay as they were printed.

Processing runs in the browser. The PDF is not uploaded to a server, and no paid API is required.

## Requirements

- Node.js 22.13 or newer (required by the PDF.js build)
- A modern Chromium, Firefox, or Safari

## Run locally

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173).

Useful checks without a real Meesho file:

1. Choose **Load a 14-label demo**.
2. Choose **Sort labels**.
3. Review the groups. Spelling variants such as `FURR BROWN`, `FUR BROWN`, and `FURR BRWN` land together. `BLACK` / `BROWN`, sizes `M` / `L`, and `MODEL A` / `MODEL B` stay apart.
4. Choose **Generate PDFs**, then **Download all as ZIP**.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the local app |
| `npm test` | Run extraction, matching, OCR, page-copy, ZIP, 1000-page, and IndexedDB tests |
| `npm run build` | Write the production site to `dist/` |
| `npm run preview` | Serve the production build locally |

## Deploy on Vercel

The repo includes `vercel.json` for a Vite single-page app.

1. Push the project to GitHub.
2. In Vercel, import the repository.
3. Framework preset: **Vite**. Build command: `npm run build`. Output directory: `dist`.
4. Deploy. No environment variables are required.

From a machine logged into the Vercel CLI:

```bash
npm install -g vercel
vercel
```

The first OCR run downloads English language data in the browser. After that, Tesseract caches it. Text-based PDFs do not need that download.

## How a file is processed

1. **Validate.** The header is checked, then the PDF is opened. Corrupt files and password-protected files stop here with a specific message. Owner-locked files that can still be copied are accepted.
2. **Read text.** A web worker walks every page with PDF.js and rebuilds lines from text positions. Pages are read in batches so the tab stays responsive and the run can be cancelled.
3. **Find the SKU.** Only configured field labels are trusted (`SKU`, `SKU ID`, `SKU No.`, and the others in Settings). The value may be on the same line or the next line. Address lines, phone numbers, and barcode digits are not treated as SKUs. Add a new label in Settings if a layout uses a different heading.
4. **OCR fallback.** If a page has almost no text layer and OCR is enabled, that page is rendered and read with Tesseract.js. OCR is not used when the page already has text but no SKU field.
5. **Group.** Saved mappings win. Otherwise SKUs are normalised, numeric suffixes such as `001` are removed, and colour, size, and model tokens are kept as variant walls. Fuzzy matching uses Levenshtein (missing or extra characters, a single typo in a longer word) plus Fuse.js. A label that is similarly close to two products is left in its own group and is not merged.
6. **Review.** Approve, reject (split), rename, move a page, create a group, or type a SKU for an unidentified page. High-confidence groups start approved. Ambiguous and weaker matches wait for a decision.
7. **Copy pages.** pdf-lib copies the original page objects into one PDF per master product, in original page order unless you turn that off. `Unidentified.pdf` holds the rest. Each file is reopened and its page count is checked.
8. **Download.** Save one PDF, or a ZIP of all of them plus `summary.txt`.

Approved groups are written to IndexedDB. The next time that exact SKU appears, it reuses the master product name. You can correct or delete mappings, and import or export them as JSON or Excel. You do not need to upload a master catalogue first.

## Tests

`npm test` covers:

- SKU text extraction, including labels on the following line, and refusal to guess from an address
- Scanned-page OCR (image PDF with no text layer, then Tesseract)
- Spelling variants (`FUR` / `FURR`, `BRWN` / `BROWN`, `STRNG` / `STRONG`)
- Variant protection for colour, size, and model
- Ambiguous pairs left unmerged
- Original page text, dimensions, and rotation after copy
- ZIP contents and page counts
- A 1,000-page file, grouped and copied
- IndexedDB mappings, corrections, JSON, and Excel round-trips

## Project layout

```
src/lib/sku          extraction and fuzzy matching
src/lib/pdf          validation, text extraction, OCR, page copy
src/lib/grouping     review actions
src/lib/export       ZIP, JSON, and Excel
src/workers          PDF text-extraction worker
src/components       desk, review, downloads, mappings, settings
tests                the checks listed above
```

## Limits

- One shipping label per page. Multi-label pages are not split.
- The SKU has to sit under a known field label. Change the label list in Settings when a template uses a new heading.
- Password-protected PDFs cannot be copied exactly. Remove the password and upload the unlocked file.
- OCR quality depends on the scan. Failures stay in the unidentified list for a manual SKU.
- Very large files (over 400 MB) are refused so the tab is not exhausted. Files over 80 MB show a warning.
