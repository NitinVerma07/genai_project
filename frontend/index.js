
// Automatically works whether opened on port 8000 (FastAPI) OR port 5500 (Live Server)
const API_BASE = window.location.port === "8000" ? "" : "http://127.0.0.1:8000";
async function loadHistory() {
const listEl = document.getElementById("history-list");
listEl.innerHTML = "<p>Loading history...</p>";

try {
const res = await fetch(`${API_BASE}/api/history`);
if (!res.ok) throw new Error(`HTTP ${res.status}`);
const data = await res.json();
const rows = data.history;


listEl.innerHTML = "";
rows.forEach((row) => {
  const card = document.createElement("div");
  card.style.cssText = "border: 1px solid #333; padding: 12px; margin-bottom: 10px; border-radius: 8px;";

  const title = document.createElement("strong");
  title.textContent = `#${row.id} — ${row.input_text.slice(0, 60)}...`;

  const body = document.createElement("p");
  try {
    const parsed = JSON.parse(row.summary);
    body.textContent = parsed.reality_check || row.summary;
  } catch {
    body.textContent = row.summary;
  }


  card.append(title, body);
  listEl.appendChild(card);
});
} catch (err) {
listEl.innerHTML = `<p style="color: #ff6b6b;">Failed to load history: ${err.message}</p>`;
}
}
window.addEventListener("DOMContentLoaded", loadHistory);



async function analyzeText() {
  const text = document.getElementById("userInput").value;
  const stage = document.getElementById("stageSelect").value; // <-- ADDED: Read selected stage
  const btn = document.getElementById("analyzeBtn");
  const outputBox = document.getElementById("outputBox");

  if (!text.trim()) {
    alert("Please enter your query or background first!");
    return;
  }

  btn.disabled = true;
  btn.innerText = "Generating Roadmap...";
  outputBox.style.display = "none";
  outputBox.classList.remove("error");

  try {
    const response = await fetch(`${API_BASE}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text, stage: stage }) // <-- UPDATED: Send stage + text
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || "Server error occurred");
    }

    // <-- UPDATED: Render the 4 structured guidance sections safely using DOM nodes
    const g = data.guidance;
    outputBox.innerHTML = "";

    const addSection = (heading, items) => {
      const h4 = document.createElement("h4");
      h4.style.cssText = "color: #38bdf8; margin: 12px 0 6px 0;";
      h4.textContent = heading;
      outputBox.appendChild(h4);

      if (Array.isArray(items)) {
        const ul = document.createElement("ul");
        ul.style.margin = "0 0 8px 18px";
        items.forEach((item) => {
          const li = document.createElement("li");
          li.textContent = item;
          ul.appendChild(li);
        });
        outputBox.appendChild(ul);
      } else {
        const p = document.createElement("p");
        p.style.margin = "0 0 8px 0";
        p.textContent = items;
        outputBox.appendChild(p);
      }
    };

    addSection("1. Reality Check", g.reality_check);
    addSection("2. High-ROI Questions You Should Ask", g.questions_you_should_ask);
    addSection("3. Immediate Action Plan", g.action_plan);
    addSection("4. Safe Backup Paths", g.backup_paths);

    outputBox.style.display = "block";
    await loadHistory(); // <-- MOVED HERE: Refresh history only after POST succeeds!
  } catch (err) {
    outputBox.innerText = "Error: " + err.message;
    outputBox.classList.add("error");
    outputBox.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.innerText = "Get Guidance & Smart Questions";
  }
}

