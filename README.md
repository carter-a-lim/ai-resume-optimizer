# ATS Tailor — Simple Resume Rewriter

A small single-page static app that helps you extract ATS-focused keywords from a job description (via Gemini), apply those keywords to optimize a resume, edit the optimized resume in an Inputs-style editor, preview the result, and export a single-page A4 PDF rendered with html2pdf.js.

This README explains how the project is organized, how the AI + PDF flows work, and common tweaks you may want to make.

## Project structure

- `index.html` — main page and UI. Contains the Inputs panel (Basics, Skills, Projects, Experience, Education), the Preview & Export panel, and the AI Tailor panel with the Job Description and keyword chips.
- `styles.css` — all styles for the inputs, preview, AI Tailor editor, keyword chips, and export-related rules.
- `script.js` — application logic: collect inputs, render preview HTML, Gemini integration (keyword extraction + optimize), editable optimized editor, and PDF generation with html2pdf.

## High-level flow

1. User fills the Inputs panel or pastes a Job Description into the AI Tailor section.
2. Click `Get Keywords` to ask Gemini to extract ATS keywords from the JD. Keywords appear as "chips" you can add/remove.
3. Click `optimize for keywords using ai` to send the current resume + keywords to Gemini for an optimized resume JSON.
4. The optimized output is shown in an Inputs-style editor in the AI Tailor panel (editable). You can `Update Preview` to regenerate the preview and PDF.
5. Download the PDF from the AI Tailor panel or use the main `Export PDF` button on the right panel.

## Key implementation notes

- Gemini integration

  - Calls are made client-side against the Google Generative Language endpoint in `script.js`.
  - The UI stores your Gemini API key locally in `localStorage` when you click `Save Key`. For public deployments, always proxy requests server-side to avoid exposing API keys.
  - Main functions in `script.js`:
    - `geminiAnalyze({apiKey, model, jd})` — returns a keyword array from the JD.
    - `geminiOptimize({apiKey, model, payload})` — asks Gemini to rewrite/optimize the resume JSON for ATS.

- Preview HTML

  - The preview displayed in the right panel is produced by `getResumeHTML(data)` (in `script.js`), which returns the HTML string used both for the on-page preview and for PDF generation.
  - `renderResume(data)` injects that HTML into `#preview` and calls `fitPreviewToWrap()` to scale the preview to fit the UI.

- PDF generation
  - The app uses `html2pdf.js` (bundle of html2canvas + jsPDF). The script is included in `index.html` via CDN.
  - PDF generation is handled by `makePdfBlobUrlFromHTML(htmlString, filename)` in `script.js`.
  - For parity, both the right-panel `Export PDF` button and the AI Tailor optimized-PDF generation pipeline use html2pdf with the same jsPDF/html2canvas options (format: A4, unit: mm, scale 2) to produce the PDF.
  - The temporary DOM node used for export is created off-screen, given the same `preview resume` classes and a constrained width/padding so PDF output matches the on-screen preview and avoids clipping.

## How to use locally (no server required)

1. Open `index.html` in your browser (double-click or `Open File` in your browser).
2. Enter your Gemini API key in the top-right field and click `Save Key`.
3. Fill in your resume inputs or paste a job description and click `Get Keywords`.
4. Use `optimize for keywords using ai` to generate optimized content; edit in the AI Tailor editor; click `Update Preview` to regenerate the preview.
5. Download the optimized PDF from the AI Tailor panel or click `Export PDF` from the main Preview panel.

Note: Because the app runs client-side, some browsers may block file:// resource loading for fonts or CORS-limited assets. If you see font rendering differences, opening the project via a simple local server (e.g., `python -m http.server`) fixes that.

## Configuration / Tweakables

- Change model: the `<select id="model">` in `index.html` lets you pick models (e.g., `gemini-2.5-flash`). The value is read when making Gemini calls.
- PDF margins & wrapping: `makePdfBlobUrlFromHTML` contains the html2pdf options and export-only CSS. To make lines break earlier (prevent right-edge clipping), increase the left/right padding inside the temporary `.preview.resume` or increase the left/right margins in the html2pdf options. Values are in mm.
  - Example: `opt.margin = [10, 14, 10, 14]` and `page.style.padding = '10mm 16mm'`.
- Fonts: the page loads Inter from Google Fonts. If PDFs render with slightly different spacing, ensure fonts are available or load them in the export node (the code waits for `document.fonts.ready` before capturing).

## Troubleshooting

- Clipped letters on the right edge of PDF

  - Increase the side padding inside `makePdfBlobUrlFromHTML` or increase the html2pdf left/right margins by a few mm. The repo includes a conservative default; bump it if clipping persists.

- Blank / white PDFs

  - Ensure `html2pdf.js` CDN is reachable. Some browsers block cross-origin resources when opened via `file://` — run a local server if you see blank outputs.
  - The export code tries to use data URLs for embedding and falls back to blob URLs for downloads; if one shows a blank embed, open the PDF in a new tab using the download link to confirm contents.

- Gemini API errors
  - If Gemini returns errors, check the browser console; the code logs the raw Gemini response when parsing fails.
  - For public deployments, proxy Gemini requests server-side instead of calling from the client.

## Development notes

- Primary files to edit:

  - UI/structure: `index.html`
  - Styling: `styles.css` (preview layout + export-only CSS live in `script.js` export helper)
  - Logic: `script.js` (collecting inputs, rendering HTML, Gemini calls, PDF generation, editor builder)

- Useful helpers inside `script.js`:

  - `collectData()` — read inputs into the canonical resume JSON structure.
  - `getResumeHTML(data)` — generate the HTML string used for on-screen preview and export.
  - `fitPreviewToWrap()` — scales the on-screen A4 preview to the available UI container.
  - `makePdfBlobUrlFromHTML(htmlString, filename)` — generates the PDF blob + URL + dataUrl.

- Tests to verify changes:
  - Edit some long lines in a bullet; export PDF and check the right side for clipping.
  - Change the margin/padding numbers in `makePdfBlobUrlFromHTML` and re-export to compare.

## Next improvements (ideas)

- Server-side proxy for Gemini to hide API keys and add rate-limiting.
- Add a "print preview" or visual ruler to compare on-screen preview and exported PDF frame-to-frame.
- Option to choose PDF page size (A4/letter) or adjust padding per page size.
- Add unit/integration tests for the JSON parsing and Gemini response handling.

If you want, I can add a short section showing the exact JSON shapes Gemini expects and an example of a response payload — or I can add a small script to run a local test server for serving `index.html` (useful when working with fonts/CORS). Which would you like next?
