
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
  body.textContent = row.summary;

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
  const btn = document.getElementById("analyzeBtn");
  const outputBox = document.getElementById("outputBox");

  if (!text.trim()) {
    alert("Please paste some text first!");
    return;
  }

  btn.disabled = true;
  btn.innerText = "Analyzing...";
  outputBox.style.display = "none";
  outputBox.classList.remove("error");

  try {
    const response = await fetch(`${API_BASE}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text })
    });
 

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || "Server error occurred");
    }

    outputBox.innerText = data.summary;
    outputBox.style.display = "block";
  } catch (err) {
    outputBox.innerText = "Error: " + err.message;
    outputBox.classList.add("error");
    outputBox.style.display = "block";
    await loadHistory();
  } finally {
    btn.disabled = false;
    btn.innerText = "Summarize with AI";
  }
}
