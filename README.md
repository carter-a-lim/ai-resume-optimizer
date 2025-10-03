# How to use this project

A compact guide to run and use the ATS Tailor app (resume optimizer + PDF export).

---

## Hosted (GitHub Pages)

Live demo: [https://carter-a-lim.github.io/ai-resume-optimizer/](https://carter-a-lim.github.io/ai-resume-optimizer/)

Steps:

1. Open the Pages URL above in your browser.
2. Enter your Gemini API key in the top-right field and click **Save Key**.
3. Fill out the **Input** box with your acheivements and experience
4. Paste a job description into the **Job Description** box and click **Get Keywords**.
5. Review and edit the detected keywords (add/remove chips as needed).
6. Click **optimize for keywords using ai** to generate optimized resume content.
7. Edit the optimized fields in the left editor if desired. Click **Update Preview** to regenerate the preview.
8. Click **Download PDF** (AI Tailor panel) or **Export PDF** (main preview) to download the A4 PDF.

---

## Run locally

1. Open `index.html` in your browser (double-click or `Open File`).
2. Follow the same steps as above: enter key, Get Keywords, Optimize, Update Preview, Download PDF.

Note: If fonts or CORS assets look different via `file://`, run a simple server (e.g., `python -m http.server`) and open the site at `http://localhost:8000`.

---

## Screenshots (placeholders)

![screenshot](https://github.com/user-attachments/assets/1e42e306-0060-406a-a94c-5d14bc89292d)

![creenshot](https://github.com/user-attachments/assets/3ff42cc4-c3fe-43e2-9ad2-9eb99abfbee7)

---

That's it — use the Pages link above to share the live demo and replace the screenshot files in `./screenshots/` with your actual images for the README to show them on GitHub Pages.
