// ---- Simple state ----
const $ = (sel) => document.querySelector(sel);
const statusPill = $("#status");
const setStatus = (txt) => {
  if (statusPill) statusPill.textContent = txt;
  // otherwise no-op (pill removed)
};

// Load/save API key locally
const apiKeyInput = $("#apiKey");
const savedKey = localStorage.getItem("gemini_api_key") || "";
if (savedKey) apiKeyInput.value = savedKey;
$("#saveKeyBtn").addEventListener("click", () => {
  localStorage.setItem("gemini_api_key", apiKeyInput.value.trim());
  setStatus("key saved");
});

// Helpers
function safeJSON(val, fallback) {
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

async function waitForFonts() {
  if (document.fonts && document.fonts.ready) {
    try {
      // give fonts up to ~800ms to settle; don't block forever
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => setTimeout(r, 800)),
      ]);
    } catch {}
  }
}
function nextFrame() {
  return new Promise((r) =>
    requestAnimationFrame(() => requestAnimationFrame(r))
  );
}

// Generate a PDF blob URL from HTML content using html2pdf
async function makePdfBlobUrlFromHTML(
  htmlString,
  filename = "optimized_resume.pdf"
) {
  // Offscreen host (no transforms/flex from app)
  const host = document.createElement("div");
  host.style.position = "fixed";
  host.style.left = "-99999px";
  host.style.top = "0";
  host.style.width = "100%";
  document.body.appendChild(host);

  const CONTENT_WIDTH_MM = 180;

  // Clone with same classes as preview, but override top spacing
  host.innerHTML = `
    <style>
      /* Export-only resets to remove top whitespace */
      /* Constrain content width and add horizontal padding to prevent right-edge clipping */
      .preview.resume { box-sizing: border-box; width:210mm; padding:10mm 14mm; padding-top:0 !important; }
      .preview.resume > *:first-child { margin-top: 0 !important; }
      .preview.resume h1, .preview.resume h2, .preview.resume h3 { margin-top: 0 !important; }
      .preview.resume .text-column {
        inline-size: ${CONTENT_WIDTH_MM}mm;     /* <= tighten this for earlier wraps */
        max-inline-size: ${CONTENT_WIDTH_MM}mm;
      }
    </style>
    <div id="__export_preview" class="preview resume" style="transform:none;">
      ${htmlString}
    </div>
  `;
  const target = host.querySelector("#__export_preview");

  // Wait for fonts/layout
  if (document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => setTimeout(r, 800)),
      ]);
    } catch {}
  }
  await new Promise((r) =>
    requestAnimationFrame(() => requestAnimationFrame(r))
  );

  // Use SAME options as your regular export; increase left/right margins slightly
  const opt = {
    margin: [-80, 5, 10, 5], // [top, left, bottom, right] in mm — larger side margins prevent clipping
    filename,
    image: { type: "jpeg", quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
    jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
  };

  const blob = await html2pdf().set(opt).from(target).outputPdf("blob");

  document.body.removeChild(host);

  const url = URL.createObjectURL(blob);
  let dataUrl;
  try {
    dataUrl = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  } catch {
    dataUrl = url;
  }

  return { url, blob, dataUrl };
}

function skillsArray(str) {
  return (str || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

// ---- Persistence (localStorage) ----
const STORAGE_KEY = "ats_tailor_resume_state";
const MODEL_KEY = "ats_tailor_model";

function saveState() {
  const state = collectData();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  return safeJSON(raw, null);
}

function saveModelSelection() {
  try {
    localStorage.setItem(MODEL_KEY, $("#model").value);
  } catch {}
}

function loadModelSelection() {
  const saved = localStorage.getItem(MODEL_KEY);
  if (saved) {
    const sel = $("#model");
    if (sel) sel.value = saved;
  }
}

function debounce(fn, wait) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(null, args), wait);
  };
}

// Basic HTML render (ATS-safe)
function renderResume(data) {
  // reuse HTML generator so it can be used both for preview and PDF creation
  $("#preview").innerHTML = getResumeHTML(data);
  fitPreviewToWrap();
}

// Return HTML string for a resume preview (used by renderResume and PDF generator)
function getResumeHTML(data) {
  const { basics, skills, projects, experience, education } = data;
  const esc = (s) =>
    (s || "").replace(
      /[&<>]/g,
      (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[m])
    );
  const list = (arr) =>
    arr && arr.length
      ? `<ul class="bul">${arr.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`
      : "";
  const secItems = (arr, getHdr) =>
    (arr || [])
      .map(
        (it) => `
      <div class="item">
        <div><strong>${esc(getHdr(it))}</strong>${
          it.dates ? ` <span class="muted">(${esc(it.dates)})</span>` : ""
        }</div>
        ${list(it.bullets || [])}
      </div>`
      )
      .join("");

  const skillsLine = (skills || []).join(", ");

  return `
      <div>
        <h1>${esc(basics.name || "")}</h1>
        <div class="small">${[
          basics.title,
          basics.location,
          basics.phone,
          basics.email,
          basics.links,
        ]
          .filter(Boolean)
          .map(esc)
          .join(" · ")}</div>

        <div class="sec">
          <h3>Skills</h3>
          <div>${esc(skillsLine)}</div>
        </div>

        ${
          projects?.length
            ? `
        <div class="sec">
          <h3>Projects</h3>
          ${secItems(projects, (p) => p.name || "Project")}
        </div>`
            : ""
        }

        ${
          experience?.length
            ? `
        <div class="sec">
          <h3>Experience</h3>
          ${secItems(
            experience,
            (e) => `${e.role || "Role"}, ${e.company || "Company"}`
          )}
        </div>`
            : ""
        }

        ${
          education?.length
            ? `
        <div class="sec">
          <h3>Education</h3>
          ${secItems(education, (e) => `${e.school || ""} — ${e.degree || ""}`)}
        </div>`
            : ""
        }
      </div>
    `;
}

function collectData() {
  // basics
  const basics = {
    name: $("#name").value.trim(),
    title: $("#title").value.trim(),
    location: $("#location").value.trim(),
    phone: $("#phone").value.trim(),
    email: $("#email").value.trim(),
    links: $("#links").value.trim(),
  };

  // skills
  const skills = ($("#skills").value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  // projects
  const projects = [...document.querySelectorAll(".project-block")].map(
    (block) => ({
      name: block.querySelector(".proj-name").value.trim(),
      dates: block.querySelector(".proj-dates").value.trim(),
      bullets: [...block.querySelectorAll(".proj-bullet")]
        .map((b) => b.value.trim())
        .filter(Boolean),
    })
  );

  // experience
  const experience = [...document.querySelectorAll(".exp-block")].map(
    (block) => ({
      company: block.querySelector(".exp-company").value.trim(),
      role: block.querySelector(".exp-role").value.trim(),
      dates: block.querySelector(".exp-dates").value.trim(),
      bullets: [...block.querySelectorAll(".exp-bullet")]
        .map((b) => b.value.trim())
        .filter(Boolean),
    })
  );

  // education
  const education = [...document.querySelectorAll(".edu-block")].map(
    (block) => ({
      school: block.querySelector(".edu-school").value.trim(),
      degree: block.querySelector(".edu-degree").value.trim(),
      dates: block.querySelector(".edu-dates").value.trim(),
    })
  );

  return {
    basics,
    skills,
    projects,
    experience,
    education,
    jd: $("#jd").value.trim(),
  };
}

function addProject() {
  const wrap = document.createElement("div");
  wrap.className = "project-block";
  wrap.innerHTML = `
    <div class="block-head">
      <span class="block-title">Project</span>
      <div class="block-controls">
        <button type="button" class="move-btn" title="Move up">↑</button>
        <button type="button" class="move-btn" title="Move down">↓</button>
        <button type="button" class="block-delete secondary" title="Delete">Delete</button>
      </div>
    </div>
    <label>Project Name</label><input type="text" class="proj-name"/>
    <label>Dates</label><input type="text" class="proj-dates"/>
    <label>Bullets</label>
    <div class="bullets"></div>
    <button type="button" class="add-bullet">+ Bullet</button>
    <hr/>
  `;
  $("#projectsArea").appendChild(wrap);
  // ensure at least one bullet field exists
  const bullets = wrap.querySelector(".bullets");
  const first = document.createElement("textarea");
  first.className = "proj-bullet";
  bullets.appendChild(first);
  // handle add bullet
  wrap.querySelector(".add-bullet").addEventListener("click", () => {
    const ta = document.createElement("textarea");
    ta.className = "proj-bullet";
    bullets.appendChild(ta);
  });
  wrap.querySelector(".block-delete").addEventListener("click", () => {
    wrap.remove();
    debouncedSave();
  });
  // Move up/down handlers
  const moveBtns = wrap.querySelectorAll(".move-btn");
  moveBtns[0].addEventListener("click", () => moveBlockUp(wrap));
  moveBtns[1].addEventListener("click", () => moveBlockDown(wrap));
}

function addExperience() {
  const wrap = document.createElement("div");
  wrap.className = "exp-block";
  wrap.innerHTML = `
    <div class="block-head">
      <span class="block-title">Experience</span>
      <div class="block-controls">
        <button type="button" class="move-btn" title="Move up">↑</button>
        <button type="button" class="move-btn" title="Move down">↓</button>
        <button type="button" class="block-delete secondary" title="Delete">Delete</button>
      </div>
    </div>
    <label>Company</label><input type="text" class="exp-company"/>
    <label>Role</label><input type="text" class="exp-role"/>
    <label>Dates</label><input type="text" class="exp-dates"/>
    <label>Bullets</label>
    <div class="bullets"></div>
    <button type="button" class="add-bullet">+ Bullet</button>
    <hr/>
  `;
  $("#experienceArea").appendChild(wrap);
  const bullets = wrap.querySelector(".bullets");
  const first = document.createElement("textarea");
  first.className = "exp-bullet";
  bullets.appendChild(first);
  wrap.querySelector(".add-bullet").addEventListener("click", () => {
    const ta = document.createElement("textarea");
    ta.className = "exp-bullet";
    bullets.appendChild(ta);
  });
  wrap.querySelector(".block-delete").addEventListener("click", () => {
    wrap.remove();
    debouncedSave();
  });
  // Move up/down handlers
  const moveBtns = wrap.querySelectorAll(".move-btn");
  moveBtns[0].addEventListener("click", () => moveBlockUp(wrap));
  moveBtns[1].addEventListener("click", () => moveBlockDown(wrap));
}

function addEducation() {
  const wrap = document.createElement("div");
  wrap.className = "edu-block";
  wrap.innerHTML = `
    <div class="block-head">
      <span class="block-title">Education</span>
      <div class="block-controls">
        <button type="button" class="move-btn" title="Move up">↑</button>
        <button type="button" class="move-btn" title="Move down">↓</button>
        <button type="button" class="block-delete secondary" title="Delete">Delete</button>
      </div>
    </div>
    <label>School</label><input type="text" class="edu-school"/>
    <label>Degree</label><input type="text" class="edu-degree"/>
    <label>Dates</label><input type="text" class="edu-dates"/>
    <div class="edu-foot"></div>
    <hr/>
  `;
  $("#educationArea").appendChild(wrap);
  wrap.querySelector(".block-delete").addEventListener("click", () => {
    wrap.remove();
    debouncedSave();
  });
  // Move up/down handlers
  const moveBtns = wrap.querySelectorAll(".move-btn");
  moveBtns[0].addEventListener("click", () => moveBlockUp(wrap));
  moveBtns[1].addEventListener("click", () => moveBlockDown(wrap));
}

// Move block up/down functions
function moveBlockUp(block) {
  const prev = block.previousElementSibling;
  if (prev) {
    block.parentNode.insertBefore(block, prev);
    debouncedSave();
  }
}

function moveBlockDown(block) {
  const next = block.nextElementSibling;
  if (next) {
    block.parentNode.insertBefore(next, block);
    debouncedSave();
  }
}

// ---- Hydration from saved state ----
function hydrateFromState(state) {
  if (!state) return;
  // basics
  $("#name").value = state.basics?.name || "";
  $("#title").value = state.basics?.title || "";
  $("#location").value = state.basics?.location || "";
  $("#phone").value = state.basics?.phone || "";
  $("#email").value = state.basics?.email || "";
  $("#links").value = state.basics?.links || "";
  // skills
  $("#skills").value = (state.skills || []).join(", ");
  // jd
  $("#jd").value = state.jd || "";

  // projects
  const projArr = state.projects || [];
  projArr.forEach((p) => {
    addProject();
    const block = [...document.querySelectorAll(".project-block")].pop();
    block.querySelector(".proj-name").value = p.name || "";
    block.querySelector(".proj-dates").value = p.dates || "";
    const bulletsWrap = block.querySelector(".bullets");
    bulletsWrap.innerHTML = "";
    if (p.bullets && p.bullets.length) {
      p.bullets.forEach((b) => {
        const ta = document.createElement("textarea");
        ta.className = "proj-bullet";
        ta.value = b || "";
        bulletsWrap.appendChild(ta);
      });
    } else {
      const ta = document.createElement("textarea");
      ta.className = "proj-bullet";
      bulletsWrap.appendChild(ta);
    }
  });

  // experience
  const expArr = state.experience || [];
  expArr.forEach((e) => {
    addExperience();
    const block = [...document.querySelectorAll(".exp-block")].pop();
    block.querySelector(".exp-company").value = e.company || "";
    block.querySelector(".exp-role").value = e.role || "";
    block.querySelector(".exp-dates").value = e.dates || "";
    const bulletsWrap = block.querySelector(".bullets");
    bulletsWrap.innerHTML = "";
    if (e.bullets && e.bullets.length) {
      e.bullets.forEach((b) => {
        const ta = document.createElement("textarea");
        ta.className = "exp-bullet";
        ta.value = b || "";
        bulletsWrap.appendChild(ta);
      });
    } else {
      const ta = document.createElement("textarea");
      ta.className = "exp-bullet";
      bulletsWrap.appendChild(ta);
    }
  });

  // education
  const eduArr = state.education || [];
  eduArr.forEach((ed) => {
    addEducation();
    const block = [...document.querySelectorAll(".edu-block")].pop();
    block.querySelector(".edu-school").value = ed.school || "";
    block.querySelector(".edu-degree").value = ed.degree || "";
    block.querySelector(".edu-dates").value = ed.dates || "";
  });
}

// ---- Autosave wiring ----
const debouncedSave = debounce(() => {
  saveState();
  const d = collectData();
  renderResume({
    basics: d.basics,
    skills: d.skills,
    projects: d.projects,
    experience: d.experience,
    education: d.education,
  });
  fitPreviewToWrap();
}, 300);

function wireAutosave() {
  document.addEventListener(
    "input",
    (e) => {
      if (
        e.target.matches(
          "input[type='text'], input[type='email'], textarea, select"
        )
      ) {
        debouncedSave();
      }
    },
    { passive: true }
  );
  document.addEventListener(
    "change",
    (e) => {
      if (e.target.matches("select#model")) {
        saveModelSelection();
        debouncedSave();
      }
    },
    { passive: true }
  );
}

// ---- JD analysis (keyword extraction) — simple baseline ----
const TECH_TERMS = [
  "python",
  "javascript",
  "typescript",
  "html",
  "css",
  "react",
  "node",
  "rest",
  "api",
  "sql",
  "postgres",
  "supabase",
  "firebase",
  "render",
  "vercel",
  "netlify",
  "git",
  "github",
  "testing",
  "unit testing",
  "ci",
  "cd",
  "deployment",
  "frontend",
  "backend",
  "full-stack",
  "ux",
  "ui",
  "figma",
  "docker",
  "kubernetes",
  "cloud",
  "gcp",
  "aws",
  "azure",
];
function analyzeJD(jd) {
  const text = jd.toLowerCase();
  const hits = new Set();
  for (const t of TECH_TERMS) if (text.includes(t)) hits.add(t);
  return [...hits];
}

// ---- Gemini analyze (ask model to extract ATS-focused keywords) ----
async function geminiAnalyze({ apiKey, model, jd }) {
  startGeminiGlow();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = `You are an expert at parsing job descriptions for Applicant Tracking Systems (ATS).\nGiven the following job description, return a JSON array (only the JSON array) of recommended keywords, skills, tools, and short phrases (1-3 words each) that an applicant should include on their resume to maximize ATS matching. Only include items that are explicitly implied by the job description. Do NOT invent unrelated skills. Example output:\n["python", "sql", "rest api"]\n\nJob description:\n"""${jd}"""`;

  const body = {
    contents: [
      {
        role: "user",
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      temperature: 0.0,
      maxOutputTokens: 300,
      responseMimeType: "text/plain",
    },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";

  // Try to extract JSON array from model output
  let arr = null;
  try {
    arr = JSON.parse(text);
    if (!Array.isArray(arr)) throw new Error("not-array");
  } catch (e) {
    // Fallback: try to find a JSON array substring
    const m = text.match(/\[([\s\S]*?)\]/);
    if (m) {
      try {
        arr = JSON.parse(m[0]);
      } catch (e2) {
        arr = null;
      }
    }
  }
  if (!arr) {
    // As a last resort, return simple keyword extraction from local analyzer
    stopGeminiGlow();
    return analyzeJD(jd);
  }
  return arr
    .map((s) => (typeof s === "string" ? s.trim() : String(s)))
    .filter(Boolean)
    .map((s) => s.toLowerCase());
}

// store latest keywords from AI
let latestAIKeywords = null;

// Keyword chips UI helpers
function renderKeywordChips() {
  const list = $("#jdKeywordsList");
  if (!list) return;
  list.innerHTML = "";
  const kws = Array.isArray(latestAIKeywords) ? latestAIKeywords : [];
  kws.forEach((k, idx) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.setAttribute("data-idx", idx);
    const txt = document.createElement("span");
    txt.textContent = k;
    const btn = document.createElement("button");
    btn.className = "remove";
    btn.title = "Remove keyword";
    btn.textContent = "×";
    btn.addEventListener("click", () => {
      removeKeyword(idx);
    });
    chip.appendChild(txt);
    chip.appendChild(btn);
    list.appendChild(chip);
  });
}

function setKeywordsFromArray(arr) {
  latestAIKeywords = Array.isArray(arr)
    ? arr.map((s) => String(s).trim()).filter(Boolean)
    : [];
  renderKeywordChips();
}

function addKeyword(val) {
  if (!val || !val.trim()) return;
  latestAIKeywords = latestAIKeywords || [];
  const v = val.trim().toLowerCase();
  if (latestAIKeywords.includes(v)) return; // dedupe
  latestAIKeywords.push(v);
  renderKeywordChips();
}

function removeKeyword(idx) {
  if (!Array.isArray(latestAIKeywords)) return;
  latestAIKeywords.splice(idx, 1);
  renderKeywordChips();
}

// wire add keyword button + input
const addKeywordBtn = $("#addKeywordBtn");
const jdKeywordInput = $("#jdKeywordInput");
if (addKeywordBtn) {
  addKeywordBtn.addEventListener("click", () => {
    addKeyword(jdKeywordInput.value);
    jdKeywordInput.value = "";
  });
}
if (jdKeywordInput) {
  jdKeywordInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addKeyword(jdKeywordInput.value);
      jdKeywordInput.value = "";
    }
  });
}

// ---- Gemini call (v1beta/models:generateContent) ----
// Docs: ai.google.dev API reference (v1beta generateContent). :contentReference[oaicite:5]{index=5}
async function geminiRewrite({ apiKey, model, payload }) {
  startGeminiGlow();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    contents: [
      {
        role: "user",
        parts: [{ text: JSON.stringify(payload) }],
      },
    ],
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 800,
      responseMimeType: "application/json", // v1beta supports JSON responses. :contentReference[oaicite:6]{index=6}
    },
    systemInstruction: {
      role: "system",
      parts: [
        {
          text: `You rewrite resume bullets truthfully, concisely, and ATS-friendly.
Rules:
- Do NOT invent tools, technologies, or metrics not present in the user's input.
- Prefer exact keywords from the job description when they are truthful.
- One sentence per bullet (18–28 words), strong action verb + outcome; include a metric if available.
- Return JSON with the same structure, replacing only "bullets".`,
        },
      ],
    },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const json = await res.json();

  // Response shape: candidates[0].content.parts[0].text (JSON as string)
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    stopGeminiGlow();
    throw new Error("Model did not return JSON");
  }
  stopGeminiGlow();
  return data;
}

// Background glow helpers for Gemini calls
function startGeminiGlow() {
  document.body.classList.remove("gemini-glow-exit");
  document.body.classList.add("gemini-glow");
}

function stopGeminiGlow() {
  // replace with exit animation then remove classes after it's done
  document.body.classList.remove("gemini-glow");
  document.body.classList.add("gemini-glow-exit");
  // remove the exit class after the animation duration (~420ms)
  setTimeout(() => {
    document.body.classList.remove("gemini-glow-exit");
  }, 500);
}

// Build payload for AI (only bullets get rewritten; user can accept/reject)
function buildRewritePayload(data) {
  const jdKeywords =
    latestAIKeywords && latestAIKeywords.length
      ? latestAIKeywords
      : analyzeJD(data.jd);
  return {
    job_keywords: jdKeywords,
    skills: data.skills,
    projects: data.projects.map((p) => ({
      name: p.name,
      dates: p.dates,
      bullets: p.bullets,
    })),
    experience: data.experience.map((e) => ({
      company: e.company,
      role: e.role,
      dates: e.dates,
      bullets: e.bullets,
    })),
    constraints: {
      truthful: true,
      no_new_tools: true,
      max_bullets_per_item: 3,
    },
  };
}

function buildOptimizePayload(data) {
  const jdKeywords =
    latestAIKeywords && latestAIKeywords.length
      ? latestAIKeywords
      : analyzeJD(data.jd);
  return {
    job_keywords: jdKeywords,
    resume: {
      basics: data.basics,
      skills: data.skills,
      projects: data.projects,
      experience: data.experience,
      education: data.education,
    },
    instructions: {
      optimize_all_fields_for_ats: true,
      truthful: true,
      prefer_keywords: true,
    },
  };
}

// Gemini optimize (rewrite the full resume for ATS using provided keywords)
async function geminiOptimize({ apiKey, model, payload }) {
  startGeminiGlow();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const systemText = `You are an expert resume writer and ATS specialist. Given a resume JSON payload and a list of job keywords, rewrite and optimize ALL resume fields (basics, title, skills, project and experience bullets, education) to maximize ATS matching for the provided keywords. Do NOT invent facts (companies, dates, metrics) that are not present. Preserve truthfulness. Return only valid JSON with the same structure: { basics:{name,title,location,phone,email,links}, skills:[...], projects:[{name,dates,bullets:[...]}], experience:[{company,role,dates,bullets:[...]}], education:[{school,degree,dates}] }`;

  // Use systemInstruction field instead of including a system role inside contents
  const body = {
    contents: [{ role: "user", parts: [{ text: JSON.stringify(payload) }] }],
    systemInstruction: { role: "system", parts: [{ text: systemText }] },
    generationConfig: {
      temperature: 0.25,
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          basics: {
            type: "OBJECT",
            properties: {
              name: { type: "STRING" },
              title: { type: "STRING" },
              location: { type: "STRING" },
              phone: { type: "STRING" },
              email: { type: "STRING" },
              links: { type: "STRING" },
            },
            propertyOrdering: [
              "name",
              "title",
              "location",
              "phone",
              "email",
              "links",
            ],
          },
          skills: { type: "ARRAY", items: { type: "STRING" } },
          projects: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                name: { type: "STRING" },
                dates: { type: "STRING" },
                bullets: { type: "ARRAY", items: { type: "STRING" } },
              },
              propertyOrdering: ["name", "dates", "bullets"],
            },
          },
          experience: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                company: { type: "STRING" },
                role: { type: "STRING" },
                dates: { type: "STRING" },
                bullets: { type: "ARRAY", items: { type: "STRING" } },
              },
              propertyOrdering: ["company", "role", "dates", "bullets"],
            },
          },
          education: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                school: { type: "STRING" },
                degree: { type: "STRING" },
                dates: { type: "STRING" },
              },
              propertyOrdering: ["school", "degree", "dates"],
            },
          },
        },
        propertyOrdering: [
          "basics",
          "skills",
          "projects",
          "experience",
          "education",
        ],
      },
    },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  // Read raw text first so we can include it in any error messages
  const raw = await res.text();
  if (!res.ok) {
    stopGeminiGlow();
    console.error("Gemini error response:", raw);
    // include a truncated version of the server message to aid debugging
    const short = (raw || "").slice(0, 1000);
    throw new Error(`Gemini HTTP ${res.status}: ${short}`);
  }

  // Try to parse the body as JSON. With responseMimeType: application/json the API
  // should return structured JSON directly, but some surfaces return the JSON as
  // a string inside candidates[0].content.parts[0].text — handle both.
  let json = null;
  try {
    json = JSON.parse(raw);
  } catch (e) {
    // If the body is not valid JSON, bail with the raw body for debugging
    stopGeminiGlow();
    console.error("Could not parse Gemini response as JSON:", raw);
    throw new Error(
      "Could not parse Gemini response as JSON: " +
        (raw || "(empty)").slice(0, 1200)
    );
  }

  // The model output may be directly the optimized JSON or nested in candidates.parts[0].text
  let candidateContent = json;
  try {
    const cand = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof cand !== "undefined" && cand !== null) candidateContent = cand;
  } catch (e) {
    /* ignore */
  }

  let out = null;
  if (typeof candidateContent === "string") {
    try {
      out = JSON.parse(candidateContent);
    } catch (e) {
      // try to extract JSON object substring
      const m = candidateContent.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          out = JSON.parse(m[0]);
        } catch (e2) {
          out = null;
        }
      }
    }
  } else if (typeof candidateContent === "object") {
    out = candidateContent;
  }
  stopGeminiGlow();
  if (!out) throw new Error("Model did not return JSON");
  return out;
}

// Accept/Reject UI for rewrites
function showRewritePanel(original, rewritten) {
  const panel = $("#rewritePanel");
  panel.style.display = "block";
  panel.innerHTML = '<h3 style="margin:0 0 8px;">AI Suggestions</h3>';

  const blocks = [];

  function blockFor(kind, origArr, newArr) {
    const wrap = document.createElement("div");
    wrap.innerHTML = `<div class="muted" style="margin:6px 0 4px;">${kind}</div>`;
    (origArr || []).forEach((item, idx) => {
      const oBul = item.bullets || [];
      const nBul = newArr[idx]?.bullets || [];
      const section = document.createElement("div");
      section.innerHTML = `
          <div class="rewrite-item">
            <div style="flex:1">
              <div class="muted" style="margin-bottom:4px;"><strong>${
                item.name || item.role || "Item"
              }</strong></div>
              <div style="display:grid; gap:6px;">
                ${oBul
                  .map(
                    (b, i) => `
                  <div class="row" style="gap:6px;">
                    <textarea data-kind="${kind}" data-item="${idx}" data-bix="${i}" class="orig" readonly>${b}</textarea>
                    <textarea data-kind="${kind}" data-item="${idx}" data-bix="${i}" class="new">${
                      nBul[i] || ""
                    }</textarea>
                    <div class="actions">
                      <button class="apply">Use</button>
                      <button class="skip secondary">Keep</button>
                    </div>
                  </div>
                `
                  )
                  .join("")}
              </div>
            </div>
          </div>`;
      wrap.appendChild(section);
    });
    panel.appendChild(wrap);
    blocks.push(wrap);
  }

  blockFor("Projects", original.projects, rewritten.projects);
  blockFor("Experience", original.experience, rewritten.experience);

  panel.addEventListener(
    "click",
    (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      const row = e.target.closest(".row");
      if (!row) return;
      const kind = row.querySelector("textarea.new").dataset.kind;
      const itemIdx = +row.querySelector("textarea.new").dataset.item;
      const bix = +row.querySelector("textarea.new").dataset.bix;
      const orig = row.querySelector("textarea.orig").value;
      const fresh = row.querySelector("textarea.new").value.trim();

      const data = collectData();
      if (kind === "Projects") {
        if (btn.classList.contains("apply") && fresh)
          data.projects[itemIdx].bullets[bix] = fresh;
      } else {
        if (btn.classList.contains("apply") && fresh)
          data.experience[itemIdx].bullets[bix] = fresh;
      }
      if (btn.classList.contains("skip")) {
        // keep original (no change)
      }
      // write back to textareas
      $("#projects").value = JSON.stringify(data.projects, null, 2);
      $("#experience").value = JSON.stringify(data.experience, null, 2);
      renderResume({
        basics: data.basics,
        skills: data.skills,
        projects: data.projects,
        experience: data.experience,
        education: data.education,
      });
    },
    { once: false }
  );
}

// Buttons
$("#analyzeBtn").addEventListener("click", async () => {
  try {
    setStatus("analyzing…");
    const data = collectData();
    if (!apiKeyInput.value.trim()) {
      alert(
        "Please enter your Gemini API key in the top-right field and click Save Key."
      );
      setStatus("idle");
      return;
    }
    const arr = await geminiAnalyze({
      apiKey: apiKeyInput.value.trim(),
      model: $("#model").value,
      jd: data.jd,
    });
    setKeywordsFromArray(arr);
    setStatus("done");
  } catch (err) {
    console.error(err);
    setStatus("error");
    alert("Keyword analysis error: " + err.message);
  }
});

$("#rewriteBtn").addEventListener("click", async () => {
  try {
    setStatus("optimizing…");
    const data = collectData();
    if (!apiKeyInput.value.trim()) {
      alert("Add your Gemini API key first.");
      return;
    }
    const payload = buildOptimizePayload(data);
    const optimized = await geminiOptimize({
      apiKey: apiKeyInput.value.trim(),
      model: $("#model").value,
      payload,
    });

    // Render optimized preview but do not overwrite inputs yet
    let previewData = {
      basics: optimized.basics || data.basics,
      skills: optimized.skills || data.skills,
      projects: optimized.projects || data.projects,
      experience: optimized.experience || data.experience,
      education: optimized.education || data.education,
    };

    // show preview
    renderResume(previewData);
    // show apply / revert controls in rewritePanel and embed a generated PDF
    const panel = $("#rewritePanel");
    panel.style.display = "block";
    panel.innerHTML = `<div style="margin-bottom:8px;" class="muted">Generating PDF preview…</div>`;

    try {
      const html = getResumeHTML(previewData);
      const res = await makePdfBlobUrlFromHTML(
        html,
        ($("#name").value || "resume").replace(/\s+/g, "_").toLowerCase() +
          ".pdf"
      );
      // prefer dataUrl for embedding reliability, but keep blob url for download
      let url = res.url;
      const embedSrc = res.dataUrl || res.url;

      panel.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px;">
          <div><strong>Optimized Preview (editable)</strong><div class="muted">Edit the fields on the left, then click Update Preview to see changes. You can download the PDF or apply the optimized content.</div></div>
          <div style="display:flex;gap:8px;">
            <a id="downloadOptimized" href="${url}" download style="display:inline-block;"><button>Download PDF</button></a>
            <button id="showPdfPreview">PDF Preview</button>
            <button id="updatePreview">Update Preview</button>
            <button id="applyOptimized">Apply Optimized</button>
            <button id="discardOptimized" class="secondary">Discard</button>
          </div>
        </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start;">
        <div id="optimizedInputsEditor" style="min-height:480px; padding:8px; overflow:auto;"></div>
          <div class="preview-wrap" style="height:640px; border:1px solid #304a83; border-radius:8px; overflow:auto; padding:12px; background:#f6f9ff;">
            <div id="optimizedHtmlPreview" class="preview resume">${getResumeHTML(
              previewData
            )}</div>
            <div id="optimizedPdfPreview" style="display:none;margin-top:6px;width:100%;height:100%;">${
              embedSrc
                ? `<embed src="${embedSrc}" type="application/pdf" style="width:100%;height:620px;border:0;" />`
                : ""
            }</div>
          </div>
        </div>
      `;

      // create editor functions
      const editorContainer = panel.querySelector("#optimizedInputsEditor");

      function escAttr(s) {
        return String(s || "")
          .replace(/&/g, "&amp;")
          .replace(/"/g, "&quot;")
          .replace(/</g, "&lt;");
      }

      function buildInputsEditor(container, data) {
        container.innerHTML = "";
        // Basics row
        const basics = data.basics || {};
        const row1 = document.createElement("div");
        row1.className = "row";
        row1.innerHTML = `<input id='opt_name' type='text' placeholder='Name' value="${escAttr(
          basics.name
        )}" /><input id='opt_title' type='text' placeholder='Job Title/Degree' value="${escAttr(
          basics.title
        )}" />`;
        container.appendChild(row1);
        const row2 = document.createElement("div");
        row2.className = "row";
        row2.innerHTML = `<input id='opt_location' type='text' placeholder='Location' value="${escAttr(
          basics.location
        )}" /><input id='opt_phone' type='text' placeholder='Phone' value="${escAttr(
          basics.phone
        )}" />`;
        container.appendChild(row2);
        const row3 = document.createElement("div");
        row3.className = "row";
        row3.innerHTML = `<input id='opt_email' type='email' placeholder='Email' value="${escAttr(
          basics.email
        )}" /><input id='opt_links' type='text' placeholder='Links' value="${escAttr(
          basics.links
        )}" />`;
        container.appendChild(row3);

        // skills
        const skillsLabel = document.createElement("label");
        skillsLabel.textContent = "Skills (comma-separated)";
        container.appendChild(skillsLabel);
        const skillsInp = document.createElement("input");
        skillsInp.id = "opt_skills";
        skillsInp.type = "text";
        skillsInp.placeholder = "eg: Python, JavaScript";
        skillsInp.value = (data.skills || []).join(", ");
        container.appendChild(skillsInp);

        // Projects
        const projDet = document.createElement("details");
        projDet.className = "section";
        projDet.open = true;
        const projSum = document.createElement("summary");
        projSum.textContent = "PROJECTS";
        projDet.appendChild(projSum);
        const projArea = document.createElement("div");
        projArea.id = "opt_projects_area";
        projDet.appendChild(projArea);
        const addProjBtn = document.createElement("button");
        addProjBtn.type = "button";
        addProjBtn.textContent = "+ Add Project";
        addProjBtn.className = "add-section";
        addProjBtn.addEventListener("click", () => {
          addProjBlock(projArea, { name: "", dates: "", bullets: [] });
        });
        projDet.appendChild(addProjBtn);
        container.appendChild(projDet);

        // Experience
        const expDet = document.createElement("details");
        expDet.className = "section";
        expDet.open = true;
        const expSum = document.createElement("summary");
        expSum.textContent = "EXPERIENCE";
        expDet.appendChild(expSum);
        const expArea = document.createElement("div");
        expArea.id = "opt_experience_area";
        expDet.appendChild(expArea);
        const addExpBtn = document.createElement("button");
        addExpBtn.type = "button";
        addExpBtn.textContent = "+ Add Experience";
        addExpBtn.className = "add-section";
        addExpBtn.addEventListener("click", () => {
          addExpBlock(expArea, {
            company: "",
            role: "",
            dates: "",
            bullets: [],
          });
        });
        expDet.appendChild(addExpBtn);
        container.appendChild(expDet);

        // Education
        const eduDet = document.createElement("details");
        eduDet.className = "section";
        eduDet.open = true;
        const eduSum = document.createElement("summary");
        eduSum.textContent = "EDUCATION";
        eduDet.appendChild(eduSum);
        const eduArea = document.createElement("div");
        eduArea.id = "opt_education_area";
        eduDet.appendChild(eduArea);
        const addEduBtn = document.createElement("button");
        addEduBtn.type = "button";
        addEduBtn.textContent = "+ Add Education";
        addEduBtn.className = "add-section";
        addEduBtn.addEventListener("click", () => {
          addEduBlock(eduArea, { school: "", degree: "", dates: "" });
        });
        eduDet.appendChild(addEduBtn);
        container.appendChild(eduDet);

        // fill with data
        (data.projects || []).forEach((p) => addProjBlock(projArea, p));
        (data.experience || []).forEach((e) => addExpBlock(expArea, e));
        (data.education || []).forEach((ed) => addEduBlock(eduArea, ed));
      }

      function addProjBlock(area, p) {
        const wrap = document.createElement("div");
        wrap.className = "project-block";
        wrap.innerHTML = `
    <div class="block-head">
      <span class="block-title">Project</span>
      <div class="block-controls">
        <button type="button" class="move-btn" title="Move up">↑</button>
        <button type="button" class="move-btn" title="Move down">↓</button>
        <button type="button" class="block-delete secondary" title="Delete">Delete</button>
      </div>
    </div>
    <label>Project Name</label><input type="text" class="proj-name" value="${escAttr(
      p.name
    )}"/>
    <label>Dates</label><input type="text" class="proj-dates" value="${escAttr(
      p.dates
    )}"/>
    <label>Bullets</label>
    <div class="bullets"></div>
    <button type="button" class="add-bullet">+ Bullet</button>
    <hr/>
  `;
        area.appendChild(wrap);
        const bullets = wrap.querySelector(".bullets");
        // populate bullets
        (p.bullets || []).forEach((b) => {
          const ta = document.createElement("textarea");
          ta.className = "proj-bullet";
          ta.value = b || "";
          bullets.appendChild(ta);
        });
        // ensure at least one bullet exists
        if (!bullets.querySelector("textarea")) {
          const first = document.createElement("textarea");
          first.className = "proj-bullet";
          bullets.appendChild(first);
        }
        // add bullet handler
        wrap.querySelector(".add-bullet").addEventListener("click", () => {
          const ta = document.createElement("textarea");
          ta.className = "proj-bullet";
          bullets.appendChild(ta);
        });
        // delete
        wrap.querySelector(".block-delete").addEventListener("click", () => {
          wrap.remove();
        });
        // Move handlers
        const moveBtns = wrap.querySelectorAll(".move-btn");
        moveBtns[0].addEventListener("click", () => moveBlockUp(wrap));
        moveBtns[1].addEventListener("click", () => moveBlockDown(wrap));
      }

      function addExpBlock(area, e) {
        const wrap = document.createElement("div");
        wrap.className = "exp-block";
        wrap.innerHTML = `
    <div class="block-head">
      <span class="block-title">Experience</span>
      <div class="block-controls">
        <button type="button" class="move-btn" title="Move up">↑</button>
        <button type="button" class="move-btn" title="Move down">↓</button>
        <button type="button" class="block-delete secondary" title="Delete">Delete</button>
      </div>
    </div>
    <label>Company</label><input type="text" class="exp-company" value="${escAttr(
      e.company
    )}"/>
    <label>Role</label><input type="text" class="exp-role" value="${escAttr(
      e.role
    )}"/>
    <label>Dates</label><input type="text" class="exp-dates" value="${escAttr(
      e.dates
    )}"/>
    <label>Bullets</label>
    <div class="bullets"></div>
    <button type="button" class="add-bullet">+ Bullet</button>
    <hr/>
  `;
        area.appendChild(wrap);
        const bullets = wrap.querySelector(".bullets");
        (e.bullets || []).forEach((b) => {
          const ta = document.createElement("textarea");
          ta.className = "exp-bullet";
          ta.value = b || "";
          bullets.appendChild(ta);
        });
        if (!bullets.querySelector("textarea")) {
          const first = document.createElement("textarea");
          first.className = "exp-bullet";
          bullets.appendChild(first);
        }
        wrap.querySelector(".add-bullet").addEventListener("click", () => {
          const ta = document.createElement("textarea");
          ta.className = "exp-bullet";
          bullets.appendChild(ta);
        });
        wrap.querySelector(".block-delete").addEventListener("click", () => {
          wrap.remove();
        });
        const moveBtns = wrap.querySelectorAll(".move-btn");
        moveBtns[0].addEventListener("click", () => moveBlockUp(wrap));
        moveBtns[1].addEventListener("click", () => moveBlockDown(wrap));
        area.appendChild(wrap);
      }

      function addEduBlock(area, ed) {
        const wrap = document.createElement("div");
        wrap.className = "edu-block";
        wrap.innerHTML = `
    <div class="block-head">
      <span class="block-title">Education</span>
      <div class="block-controls">
        <button type="button" class="move-btn" title="Move up">↑</button>
        <button type="button" class="move-btn" title="Move down">↓</button>
        <button type="button" class="block-delete secondary" title="Delete">Delete</button>
      </div>
    </div>
    <label>School</label><input type="text" class="edu-school" value="${escAttr(
      ed.school
    )}"/>
    <label>Degree</label><input type="text" class="edu-degree" value="${escAttr(
      ed.degree
    )}"/>
    <label>Dates</label><input type="text" class="edu-dates" value="${escAttr(
      ed.dates
    )}"/>
    <div class="edu-foot"></div>
    <hr/>
  `;
        area.appendChild(wrap);
        wrap.querySelector(".block-delete").addEventListener("click", () => {
          wrap.remove();
        });
        const moveBtns = wrap.querySelectorAll(".move-btn");
        moveBtns[0].addEventListener("click", () => moveBlockUp(wrap));
        moveBtns[1].addEventListener("click", () => moveBlockDown(wrap));
      }

      // render initial editor
      buildInputsEditor(editorContainer, previewData);

      // wire controls
      const previewDiv = panel.querySelector("#optimizedHtmlPreview");
      const downloadAnchor = panel.querySelector("#downloadOptimized");
      const showPdfBtn = panel.querySelector("#showPdfPreview");
      const pdfPreviewDiv = panel.querySelector("#optimizedPdfPreview");
      const updateBtn = panel.querySelector("#updatePreview");
      const applyBtn = panel.querySelector("#applyOptimized");
      const discardBtn = panel.querySelector("#discardOptimized");

      function collectEditorData() {
        const container = editorContainer;
        const o = {
          basics: {},
          skills: [],
          projects: [],
          experience: [],
          education: [],
        };
        o.basics = {
          name: container.querySelector("#opt_name")?.value || "",
          title: container.querySelector("#opt_title")?.value || "",
          location: container.querySelector("#opt_location")?.value || "",
          phone: container.querySelector("#opt_phone")?.value || "",
          email: container.querySelector("#opt_email")?.value || "",
          links: container.querySelector("#opt_links")?.value || "",
        };
        o.skills = (container.querySelector("#opt_skills")?.value || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        // projects
        [
          ...container.querySelectorAll("#opt_projects_area .project-block"),
        ].forEach((pb) => {
          const name = pb.querySelector(".proj-name")?.value || "";
          const dates = pb.querySelector(".proj-dates")?.value || "";
          const bullets = [...pb.querySelectorAll(".proj-bullet")]
            .map((t) => t.value.trim())
            .filter(Boolean);
          o.projects.push({ name, dates, bullets });
        });
        // experience
        [
          ...container.querySelectorAll("#opt_experience_area .exp-block"),
        ].forEach((eb) => {
          const company = eb.querySelector(".exp-company")?.value || "";
          const role = eb.querySelector(".exp-role")?.value || "";
          const dates = eb.querySelector(".exp-dates")?.value || "";
          const bullets = [...eb.querySelectorAll(".exp-bullet")]
            .map((t) => t.value.trim())
            .filter(Boolean);
          o.experience.push({ company, role, dates, bullets });
        });
        // education
        [
          ...container.querySelectorAll("#opt_education_area .edu-block"),
        ].forEach((edb) => {
          const school = edb.querySelector(".edu-school")?.value || "";
          const degree = edb.querySelector(".edu-degree")?.value || "";
          const dates = edb.querySelector(".edu-dates")?.value || "";
          o.education.push({ school, degree, dates });
        });
        return o;
      }

      updateBtn.addEventListener("click", async () => {
        try {
          const parsed = collectEditorData();
          previewData = parsed;
          previewDiv.innerHTML = getResumeHTML(previewData);
          try {
            URL.revokeObjectURL(url);
          } catch (e) {}
          const res2 = await makePdfBlobUrlFromHTML(
            getResumeHTML(previewData),
            ($("#name").value || "resume").replace(/\s+/g, "_").toLowerCase() +
              ".pdf"
          );
          url = res2.url;
          const embed2 = res2.dataUrl || res2.url;
          downloadAnchor.href = url;
          // update PDF preview embed if currently visible
          if (pdfPreviewDiv) {
            pdfPreviewDiv.innerHTML =
              (embed2
                ? `<embed src="${embed2}" type="application/pdf" style="width:100%;height:620px;border:0;" />`
                : "") +
              `<div style="margin-top:6px;"><a href="${url}" target="_blank">Open PDF in new tab</a></div>`;
          }
          setStatus("preview updated");
        } catch (e) {
          alert("Could not update preview: " + e.message);
        }
      });

      applyBtn.addEventListener("click", () => {
        const o = collectEditorData();
        // basics
        $("#name").value = o.basics?.name || "";
        $("#title").value = o.basics?.title || "";
        $("#location").value = o.basics?.location || "";
        $("#phone").value = o.basics?.phone || "";
        $("#email").value = o.basics?.email || "";
        $("#links").value = o.basics?.links || "";
        // skills
        $("#skills").value = (o.skills || []).join(", ");
        // projects
        $("#projectsArea").innerHTML = "";
        (o.projects || []).forEach((p) => {
          addProject();
          const block = [...document.querySelectorAll(".project-block")].pop();
          block.querySelector(".proj-name").value = p.name || "";
          block.querySelector(".proj-dates").value = p.dates || "";
          const bulletsWrap = block.querySelector(".bullets");
          bulletsWrap.innerHTML = "";
          (p.bullets || []).forEach((b) => {
            const ta = document.createElement("textarea");
            ta.className = "proj-bullet";
            ta.value = b || "";
            bulletsWrap.appendChild(ta);
          });
        });
        // experience
        $("#experienceArea").innerHTML = "";
        (o.experience || []).forEach((e) => {
          addExperience();
          const block = [...document.querySelectorAll(".exp-block")].pop();
          block.querySelector(".exp-company").value = e.company || "";
          block.querySelector(".exp-role").value = e.role || "";
          block.querySelector(".exp-dates").value = e.dates || "";
          const bulletsWrap = block.querySelector(".bullets");
          bulletsWrap.innerHTML = "";
          (e.bullets || []).forEach((b) => {
            const ta = document.createElement("textarea");
            ta.className = "exp-bullet";
            ta.value = b || "";
            bulletsWrap.appendChild(ta);
          });
        });
        // education
        $("#educationArea").innerHTML = "";
        (o.education || []).forEach((ed) => {
          addEducation();
          const block = [...document.querySelectorAll(".edu-block")].pop();
          block.querySelector(".edu-school").value = ed.school || "";
          block.querySelector(".edu-degree").value = ed.degree || "";
          block.querySelector(".edu-dates").value = ed.dates || "";
        });

        // save and re-render
        debouncedSave();
        try {
          URL.revokeObjectURL(url);
        } catch (e) {}
        panel.style.display = "none";
        alert("Optimized content applied to inputs.");
      });

      // wire PDF preview toggle
      if (showPdfBtn && pdfPreviewDiv) {
        showPdfBtn.addEventListener("click", () => {
          if (pdfPreviewDiv.style.display === "none") {
            // show PDF iframe (use latest url)
            pdfPreviewDiv.style.display = "block";
            pdfPreviewDiv.innerHTML =
              `<embed src="${url}" type="application/pdf" style="width:100%;height:620px;border:0;" />` +
              `<div style="margin-top:6px;"><a href="${url}" target="_blank">Open PDF in new tab</a></div>`;
            // hide the HTML preview for clarity
            previewDiv.style.display = "none";
            showPdfBtn.textContent = "Show HTML";
          } else {
            pdfPreviewDiv.style.display = "none";
            previewDiv.style.display = "block";
            showPdfBtn.textContent = "PDF Preview";
          }
          fitAllResumePreviews();
        });
      }

      discardBtn.addEventListener("click", () => {
        try {
          URL.revokeObjectURL(url);
        } catch (e) {}
        panel.style.display = "none";
        const d = collectData();
        renderResume({
          basics: d.basics,
          skills: d.skills,
          projects: d.projects,
          experience: d.experience,
          education: d.education,
        });
      });
    } catch (e) {
      console.error(e);
      panel.innerHTML =
        '<div class="muted">PDF generation failed. You can still apply the optimized data or retry.</div>';
      panel.innerHTML += `<div style="display:flex;gap:8px;margin-top:8px;"><button id="applyOptimized">Apply Optimized</button><button id="discardOptimized" class="secondary">Discard</button></div>`;
      panel.querySelector("#applyOptimized").addEventListener("click", () => {
        const o = previewData; /* write back ... */
        $("#name").value = o.basics?.name || "";
        $("#title").value = o.basics?.title || "";
        $("#location").value = o.basics?.location || "";
        $("#phone").value = o.basics?.phone || "";
        $("#email").value = o.basics?.email || "";
        $("#links").value = o.basics?.links || "";
        $("#skills").value = (o.skills || []).join(", ");
        debouncedSave();
        panel.style.display = "none";
        alert("Optimized content applied to inputs.");
      });
      panel.querySelector("#discardOptimized").addEventListener("click", () => {
        panel.style.display = "none";
        const d = collectData();
        renderResume({
          basics: d.basics,
          skills: d.skills,
          projects: d.projects,
          experience: d.experience,
          education: d.education,
        });
      });
    }

    setStatus("done");
  } catch (err) {
    console.error(err);
    setStatus("error");
    alert("Optimization error: " + err.message);
  }
});

$("#refreshPreviewBtn").addEventListener("click", () => {
  const d = collectData();
  renderResume({
    basics: d.basics,
    skills: d.skills,
    projects: d.projects,
    experience: d.experience,
    education: d.education,
  });
  fitPreviewToWrap();
});

$("#exportBtn").addEventListener("click", () => {
  const el = document.getElementById("preview");
  const name = ($("#name").value || "resume")
    .replace(/\s+/g, "_")
    .toLowerCase();
  const opt = {
    margin: [10, 10, 10, 10],
    filename: `${name}.pdf`,
    image: { type: "jpeg", quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true },
    jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
  };
  html2pdf().set(opt).from(el).save();
});

// Initialize: load model + state, hydrate, wire autosave, render
loadModelSelection();
const savedState = loadState();
if (savedState) {
  hydrateFromState(savedState);
  const d = collectData();
  renderResume({
    basics: d.basics,
    skills: d.skills,
    projects: d.projects,
    experience: d.experience,
    education: d.education,
  });
} else {
  renderResume({
    basics: {
      name: "",
      title: "",
      location: "",
      phone: "",
      email: "",
      links: "",
    },
    skills: [],
    projects: [],
    experience: [],
    education: [],
  });
}

wireAutosave();

// ---- Preview scaling to maintain equal margins and prevent cutoff ----
function fitPreviewToWrap() {
  const wrap = document.querySelector(".preview-wrap");
  const page = document.querySelector(".preview.resume");
  if (!wrap || !page) return;
  const wrapW = wrap.clientWidth;
  const pageW = page.offsetWidth; // 210mm in CSS px
  if (pageW === 0) return;
  let scale = Math.min(1, (wrapW - 16) / pageW); // small padding margin
  scale = Math.max(0.1, scale);
  page.style.transform = `scale(${scale})`;
}

window.addEventListener("resize", fitPreviewToWrap, { passive: true });
document.addEventListener("DOMContentLoaded", fitPreviewToWrap, { once: true });
