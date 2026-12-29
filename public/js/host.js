const socket = io();
const $ = (id) => document.getElementById(id);
let currentPin = null;
let questionTimer = null;
let currentSeconds = 20;
let currentQuizId = null;

function toast(message, error = false) {
  const el = $("toast"); el.textContent = message; el.className = "toast show" + (error ? " error" : "");
  clearTimeout(toast.timeout); toast.timeout = setTimeout(() => el.className = "toast", 2600);
}
function showOnly(id) {
  ["dashboard", "create-panel", "game-panel"].forEach((key) => $(key).classList.toggle("hidden", key !== id));
}
async function loadQuizzes() {
  const list = $("quiz-list");
  try {
    const quizzes = await fetch("/api/quizzes").then((r) => r.json());
    list.innerHTML = "";
    if (!quizzes.length) { list.innerHTML = '<div class="empty-state">No quizzes yet. Create your first one above.</div>'; return; }
    quizzes.forEach((quiz) => {
      const card = document.createElement("button"); card.className = "quiz-card"; card.type = "button";
      card.innerHTML = '<div class="quiz-card-top"><span>READY TO PLAY</span><span>↗</span></div><div><h3></h3><p>Saved for this server session</p></div><div class="quiz-card-bottom"><span></span><strong>→</strong></div>';
      card.querySelector("h3").textContent = quiz.title;
      card.querySelector(".quiz-card-bottom span").textContent = String(quiz.questionCount).padStart(2,"0") + " QUESTIONS";
      card.addEventListener("click", () => createRoom(quiz.id));
      list.appendChild(card);
    });
  } catch { list.innerHTML = '<div class="empty-state">Could not load quizzes. Is the R15quiz server running?</div>'; }
}
function makeQuestionCard(number) {
  const card = document.createElement("div"); card.className = "question-editor-card";
  card.innerHTML = '<div class="question-editor-top"><strong>QUESTION <span></span></strong><button type="button" class="remove-question">Remove</button></div><input class="text-input q-text" placeholder="Write your question…" maxlength="240" required><div class="options-editor"></div><div class="question-settings">TIME LIMIT <select class="q-seconds"><option value="10">10 seconds</option><option value="15">15 seconds</option><option value="20" selected>20 seconds</option><option value="30">30 seconds</option><option value="45">45 seconds</option><option value="60">60 seconds</option></select><span>Choose the correct answer using the circle.</span></div>';
  card.querySelector(".question-editor-top span").textContent = String(number).padStart(2,"0");
  const options = card.querySelector(".options-editor");
  ["Option 1","Option 2","Option 3","Option 4"].forEach((label, index) => {
    const row = document.createElement("label"); row.className = "option-editor";
    row.innerHTML = '<input type="radio" name="correct-' + number + '" value="' + index + '"' + (index === 0 ? " checked" : "") + '><input type="text" maxlength="100" placeholder="' + label + '"><small>' + String.fromCharCode(65 + index) + '</small>';
    options.appendChild(row);
  });
  card.querySelector(".remove-question").addEventListener("click", () => { if ($$(".question-editor-card").length === 1) return toast("Keep at least one question.", true); card.remove(); renumberQuestions(); });
  return card;
}
const $$ = (selector) => [...document.querySelectorAll(selector)];
function renumberQuestions() {
  $$(".question-editor-card").forEach((card, index) => {
    card.querySelector(".question-editor-top span").textContent = String(index + 1).padStart(2,"0");
    card.querySelectorAll('input[type="radio"]').forEach((radio) => radio.name = "correct-" + (index + 1));
  });
  $("question-count").textContent = $$(".question-editor-card").length + " QUESTION" + ($$(".question-editor-card").length === 1 ? "" : "S");
}
function resetBuilder() {
  $("quiz-form").reset(); $("question-editor").innerHTML = ""; $("question-editor").appendChild(makeQuestionCard(1)); renumberQuestions();
}
$("show-create").addEventListener("click", () => { resetBuilder(); showOnly("create-panel"); });
$("close-create").addEventListener("click", () => showOnly("dashboard"));
$("cancel-create").addEventListener("click", () => showOnly("dashboard"));
$("add-question").addEventListener("click", () => { $("question-editor").appendChild(makeQuestionCard($$(".question-editor-card").length + 1)); renumberQuestions(); });
$("quiz-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const questions = $$(".question-editor-card").map((card) => {
    const rows = [...card.querySelectorAll(".option-editor")];
    const options = rows.map((row, i) => ({ id: String.fromCharCode(97 + i), text: row.querySelector('input[type="text"]').value.trim() })).filter((o) => o.text);
    const selected = card.querySelector('input[type="radio"]:checked');
    return { text: card.querySelector(".q-text").value.trim(), seconds: Number(card.querySelector(".q-seconds").value), options, correctAnswer: selected ? String.fromCharCode(97 + Number(selected.value)) : "" };
  });
  if (questions.some((q) => q.options.length < 2 || !q.options.some((o) => o.id === q.correctAnswer))) return toast("Each question needs at least two options and a correct answer.", true);
  const payload = { title: $("quiz-title").value.trim(), description: $("quiz-description").value.trim(), questions };
  try {
    const response = await fetch("/api/quizzes", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(payload) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not save quiz.");
    toast("Quiz saved. You can start a room now."); showOnly("dashboard"); loadQuizzes();
  } catch (error) { toast(error.message, true); }
});
async function createRoom(quizId) {
  currentQuizId = quizId;
  socket.emit("host:create-room", { quizId }, (result) => {
    if (result.error) return toast(result.error, true);
    currentPin = result.pin;
    $("game-title").textContent = result.title;
    $("room-pin").textContent = result.pin;
    $("join-address").textContent = window.location.origin + "/play";
    $("lobby-area").classList.remove("hidden");
    ["question-area","results-area","final-area"].forEach((id) => $(id).classList.add("hidden"));
    $("player-list").innerHTML = '<span class="empty-players">Waiting for the first player…</span>';
    $("player-count").textContent = "0"; $("start-game").disabled = true;
    showOnly("game-panel");
  });
}
$("start-game").addEventListener("click", () => socket.emit("host:start", { pin:currentPin }));
$("end-session").addEventListener("click", () => { if (currentPin) socket.emit("host:end-room", { pin: currentPin }); currentPin = null; showOnly("dashboard"); loadQuizzes(); });
$("back-library").addEventListener("click", () => { currentPin = null; showOnly("dashboard"); loadQuizzes(); });
$("next-question").addEventListener("click", () => socket.emit("host:next", { pin:currentPin }));

socket.on("host:players", (players) => {
  $("player-count").textContent = players.length;
  $("player-list").innerHTML = "";
  if (!players.length) $("player-list").innerHTML = '<span class="empty-players">Waiting for the first player…</span>';
  players.forEach((name) => { const chip = document.createElement("span"); chip.className = "player-chip"; chip.textContent = name; $("player-list").appendChild(chip); });
  $("start-game").disabled = players.length === 0;
});
socket.on("host:question", (q) => {
  $("lobby-area").classList.add("hidden"); $("results-area").classList.add("hidden"); $("final-area").classList.add("hidden"); $("question-area").classList.remove("hidden");
  $("question-number").textContent = "QUESTION " + (q.index + 1) + " / " + q.total;
  $("host-question").textContent = q.text;
  $("host-options").innerHTML = "";
  q.options.forEach((o, i) => { const el = document.createElement("div"); el.className = "host-option"; el.innerHTML = '<span><b class="option-letter">' + String.fromCharCode(65+i) + '</b></span><span></span>'; el.lastElementChild.textContent = o.text; $("host-options").appendChild(el); });
  $("answer-count").textContent = "0 / " + q.players;
  $("progress-fill").style.width = "0%";
  startHostTimer(q.seconds);
});
function startHostTimer(seconds) {
  clearInterval(questionTimer); currentSeconds = seconds;
  const update = () => { $("timer-label").textContent = currentSeconds + " SEC"; currentSeconds--; if (currentSeconds < 0) clearInterval(questionTimer); };
  update(); questionTimer = setInterval(update, 1000);
}
socket.on("host:progress", (data) => {
  $("answer-count").textContent = data.answered + " / " + data.total;
  $("progress-fill").style.width = (data.total ? data.answered / data.total * 100 : 0) + "%";
  data.distribution.forEach((item, index) => {
    const el = $("host-options").children[index]; if (!el) return;
    el.lastElementChild.textContent = item.text + " · " + item.count;
  });
});
socket.on("host:results", (data) => {
  clearInterval(questionTimer); $("question-area").classList.add("hidden"); $("results-area").classList.remove("hidden");
  $("result-bars").innerHTML = "";
  data.distribution.forEach((item, index) => {
    const row = document.createElement("div"); row.className = "result-row" + (item.id === data.correctAnswer ? " correct" : "");
    row.innerHTML = '<span class="result-row-label"></span><span class="result-row-track"><span style="width:' + item.percent + '%"></span></span><span class="result-percent">' + item.percent + '%</span>';
    row.querySelector(".result-row-label").textContent = String.fromCharCode(65+index) + " · " + item.text;
    $("result-bars").appendChild(row);
  });
  const correct = data.distribution.find((o) => o.id === data.correctAnswer);
  $("correct-answer").textContent = "✓ Correct answer: " + (correct ? correct.text : "—") + "   ·   " + data.answered + "/" + data.total + " answered";
  $("next-question").innerHTML = data.answered || data.total ? "Next question <span>→</span>" : "Continue <span>→</span>";
});
socket.on("host:finished", (data) => {
  $("results-area").classList.add("hidden"); $("final-area").classList.remove("hidden");
  $("final-leaderboard").innerHTML = "";
  data.leaderboard.forEach((p, i) => {
    const row = document.createElement("div"); row.className = "leaderboard-row";
    row.innerHTML = '<span></span><strong></strong>'; row.firstElementChild.textContent = (i+1) + ".  " + p.name; row.lastElementChild.textContent = p.score.toLocaleString() + " pts"; $("final-leaderboard").appendChild(row);
  });
});
loadQuizzes();
