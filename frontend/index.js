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

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.textContent = "Delete";
      delBtn.style.cssText = "float: right; background: #dc2626; color: #fff; border: none; border-radius: 4px; padding: 2px 8px; cursor: pointer; font-size: 12px;";
      delBtn.onclick = async () => {
        const delRes = await fetch(`${API_BASE}/api/history/${row.id}`, { method: "DELETE" });
        if (delRes.ok) await loadHistory();
      };

      const body = document.createElement("p");
      try {
        const parsed = JSON.parse(row.summary);
        body.textContent = parsed.reality_check || row.summary;
      } catch {
        body.textContent = row.summary;
      }

      card.append(delBtn, title, body);
      listEl.appendChild(card);
    });
  } catch (err) {
    listEl.innerHTML = `<p style="color: #ff6b6b;">Failed to load history: ${err.message}</p>`;
  }
}

function enterWorkspace(name, age) {
  document.getElementById("landingView").style.display = "none";
  document.getElementById("appView").style.display = "block";
  document.getElementById("welcomeBanner").textContent = `Mentoring ${name} (Age ${age}) • FastAPI + Groq`;
  loadHistory();
}

window.addEventListener("DOMContentLoaded", () => {
  const savedName = localStorage.getItem("studentName");
  const savedAge = localStorage.getItem("studentAge");

  if (savedName && savedAge) {
    enterWorkspace(savedName, savedAge);
  }

  document.getElementById("onboardingForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("studentNameInput").value.trim();
    const age = document.getElementById("studentAgeInput").value.trim();
    if (!name || !age) return;

    localStorage.setItem("studentName", name);
    localStorage.setItem("studentAge", age);
    enterWorkspace(name, age);
  });

  document.getElementById("editProfileBtn").addEventListener("click", () => {
    document.getElementById("studentNameInput").value = localStorage.getItem("studentName") || "";
    document.getElementById("studentAgeInput").value = localStorage.getItem("studentAge") || "";
    document.getElementById("appView").style.display = "none";
    document.getElementById("landingView").style.display = "grid";
  });
});

async function analyzeText() {
  const text = document.getElementById("userInput").value;
  const stage = document.getElementById("stageSelect").value;
  const name = localStorage.getItem("studentName") || "Student";
  const age = parseInt(localStorage.getItem("studentAge"), 10) || null;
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
      body: JSON.stringify({ text: text, stage: stage, name: name, age: age })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || "Server error occurred");
    }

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
    addSection("2. High-ROI Questions You Should Ask", g.questions_to_ask || g.questions_you_should_ask || []);
    addSection("3. Immediate Action Plan", g.action_plan);
    addSection("4. Safe Backup Paths", g.backup_paths);

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.textContent = "Copy Guidance";
    copyBtn.style.cssText = "margin-top: 10px; padding: 6px 12px; background: #0284c7; color: #fff; border: none; border-radius: 6px; cursor: pointer;";
    copyBtn.onclick = async () => {
      await navigator.clipboard.writeText(outputBox.innerText.replace("Copy Guidance", "").trim());
      copyBtn.textContent = "Copied!";
      setTimeout(() => (copyBtn.textContent = "Copy Guidance"), 1500);
    };
    outputBox.appendChild(copyBtn);

    outputBox.style.display = "block";
    await loadHistory();
  } catch (err) {
    outputBox.innerText = "Error: " + err.message;
    outputBox.classList.add("error");
    outputBox.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.innerText = "Get Guidance & Smart Questions";
  }
}
