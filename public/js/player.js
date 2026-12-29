const socket = io();
const $ = (id) => document.getElementById(id);
let pin = null;
let playerName = "";
let timerInterval = null;
let secondsLeft = 20;
let latestScore = 0;
let lastSelectedOptionId = null;
function showScreen(id) {
  ["join-screen","waiting-screen","question-screen","player-results-screen","player-final-screen"].forEach((key) => $(key).classList.toggle("hidden", key !== id));
}
$("join-form").addEventListener("submit", (event) => {
  event.preventDefault();
  pin = $("pin-input").value.trim();
  playerName = $("name-input").value.trim();
  $("join-error").textContent = "";
  if (!/^\d{6}$/.test(pin)) { $("join-error").textContent = "Enter the 6-digit room PIN."; return; }
  socket.emit("player:join", { pin, name:playerName }, (result) => {
    if (result.error) { $("join-error").textContent = result.error; return; }
    $("waiting-pin").textContent = pin; $("waiting-message").textContent = "You're in, " + playerName + ". Waiting for the host to start.";
    showScreen("waiting-screen");
  });
});
socket.on("player:question", (q) => {
  clearInterval(timerInterval); lastSelectedOptionId = null; showScreen("question-screen");
  $("player-question-number").textContent = "QUESTION " + (q.index + 1) + " / " + q.total;
  $("player-question-text").textContent = q.text;
  $("answer-status").textContent = "Choose your answer";
  $("player-answer-options").innerHTML = "";
  q.options.forEach((option, index) => {
    const button = document.createElement("button"); button.type = "button"; button.className = "answer-button";
    button.innerHTML = '<span class="answer-letter">' + String.fromCharCode(65+index) + '</span><span></span>';
    button.lastElementChild.textContent = option.text;
    button.addEventListener("click", () => submitAnswer(option.id, button));
    $("player-answer-options").appendChild(button);
  });
  startPlayerTimer(q.seconds);
});
function startPlayerTimer(seconds) {
  secondsLeft = seconds; const total = seconds;
  const update = () => {
    $("player-timer").textContent = Math.max(0, secondsLeft);
    $("player-timer-fill").style.width = Math.max(0, secondsLeft / total * 100) + "%";
    secondsLeft--; if (secondsLeft < 0) clearInterval(timerInterval);
  };
  update(); timerInterval = setInterval(update, 1000);
}
function submitAnswer(optionId, button) {
  if (button.disabled) return;
  lastSelectedOptionId = optionId;
  $("player-answer-options").querySelectorAll("button").forEach((b) => { b.disabled = true; b.classList.remove("selected"); });
  button.classList.add("selected");
  socket.emit("player:answer", { pin, optionId }, (result) => {
    if (result.error) { $("answer-status").textContent = result.error; return; }
    $("answer-status").textContent = "Answer locked in. Nice!";
  });
}
socket.on("player:results", (result) => {
  clearInterval(timerInterval); showScreen("player-results-screen");
  const correct = result.correctAnswer;
  const myAnswer = result.distribution.find((item) => item.id === correct);
  const isCorrect = lastSelectedOptionId === result.correctAnswer;
  const myRank = result.leaderboard.findIndex((p) => p.name === playerName);
  const player = result.leaderboard.find((p) => p.name === playerName);
  latestScore = player ? player.score : latestScore;
  $("player-result-title").textContent = isCorrect ? "That’s correct!" : "Not quite!";
  $("player-result-copy").textContent = "The correct answer was: " + (myAnswer ? myAnswer.text : "—");
  $("player-result-stats").innerHTML = '<div><strong>' + result.answered + '/' + result.total + '</strong><span>ANSWERED</span></div><div><strong>' + (myRank >= 0 ? "#" + (myRank+1) : "—") + '</strong><span>YOUR RANK</span></div>';
  $("player-score").textContent = latestScore.toLocaleString() + " pts";
});
socket.on("player:finished", (result) => {
  clearInterval(timerInterval); showScreen("player-final-screen");
  const rank = result.leaderboard.findIndex((p) => p.name === playerName);
  const player = result.leaderboard.find((p) => p.name === playerName);
  $("final-greeting").innerHTML = "Well played<span>!</span>";
  $("player-final-rank").textContent = rank >= 0 ? "You finished #" + (rank+1) : "Thanks for playing";
  $("player-final-score").textContent = (player ? player.score.toLocaleString() : "0") + " POINTS";
});
socket.on("room:closed", () => { clearInterval(timerInterval); showScreen("join-screen"); $("join-error").textContent = "The host ended this room. You can join another game."; });
socket.on("connect_error", () => { if (!$("join-screen").classList.contains("hidden")) $("join-error").textContent = "Can't reach R15quiz right now. Check your connection and reload."; });
