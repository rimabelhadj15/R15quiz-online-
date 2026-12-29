const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 25000, pingTimeout: 20000 });
const PORT = Number(process.env.PORT) || 3000;
const quizzes = new Map();
const rooms = new Map();

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

quizzes.set("r15quiz-demo", {
  title: "R15quiz Demo",
  description: "A quick sample game to test the live quiz experience.",
  questions: [
    { text: "Which planet is known as the Red Planet?", seconds: 20, options: [{id:"a",text:"Venus"},{id:"b",text:"Mars"},{id:"c",text:"Jupiter"},{id:"d",text:"Mercury"}], correctAnswer: "b" },
    { text: "What does HTML mainly describe?", seconds: 20, options: [{id:"a",text:"A web page's structure"},{id:"b",text:"A database server"},{id:"c",text:"A Wi-Fi connection"},{id:"d",text:"An operating system"}], correctAnswer: "a" },
    { text: "How many sides does a hexagon have?", seconds: 15, options: [{id:"a",text:"Five"},{id:"b",text:"Seven"},{id:"c",text:"Six"},{id:"d",text:"Eight"}], correctAnswer: "c" }
  ]
});

app.get("/health", (_req, res) => res.json({ status: "ok", service: "R15quiz Online" }));
app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.get("/host", (_req, res) => res.sendFile(path.join(__dirname, "public", "host.html")));
app.get("/play", (_req, res) => res.sendFile(path.join(__dirname, "public", "player.html")));
app.get("/api/quizzes", (_req, res) => res.json([...quizzes.entries()].map(([id, quiz]) => ({ id, title: quiz.title, questionCount: quiz.questions.length }))));
app.get("/api/quizzes/:id", (req, res) => {
  const quiz = quizzes.get(String(req.params.id));
  if (!quiz) return res.status(404).json({ error: "Quiz not found." });
  res.json(quiz);
});
app.post("/api/quizzes", (req, res) => {
  const input = req.body;
  if (!input || typeof input.title !== "string" || !input.title.trim() || !Array.isArray(input.questions) || !input.questions.length || input.questions.length > 100) {
    return res.status(400).json({ error: "Add a title and between 1 and 100 questions." });
  }
  const questions = [];
  for (const [index, q] of input.questions.entries()) {
    if (!q || typeof q.text !== "string" || !q.text.trim() || !Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4) {
      return res.status(400).json({ error: "Question " + (index + 1) + " needs 2–4 answer options." });
    }
    const options = q.options.map((o, i) => ({ id: String(o.id || String.fromCharCode(97 + i)), text: String(o.text || "").trim().slice(0, 120) }));
    if (options.some(o => !o.text) || new Set(options.map(o => o.id)).size !== options.length || !options.some(o => o.id === String(q.correctAnswer))) {
      return res.status(400).json({ error: "Question " + (index + 1) + " needs filled options and one correct answer." });
    }
    questions.push({ text: q.text.trim().slice(0, 300), seconds: Math.max(5, Math.min(90, Number(q.seconds) || 20)), options, correctAnswer: String(q.correctAnswer) });
  }
  const id = "quiz-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  const quiz = { title: input.title.trim().slice(0, 70), description: String(input.description || "").trim().slice(0, 180), questions };
  quizzes.set(id, quiz);
  res.status(201).json({ id, title: quiz.title, questionCount: questions.length });
});

function makePin() {
  let pin;
  do { pin = String(Math.floor(100000 + Math.random() * 900000)); } while (rooms.has(pin));
  return pin;
}
function leaderboard(room) {
  return [...room.players.values()].map(p => ({ name: p.name, score: p.score, correct: p.correct }))
    .sort((a, b) => b.score - a.score || b.correct - a.correct || a.name.localeCompare(b.name));
}
function progress(room) {
  const q = room.quiz.questions[room.questionIndex];
  return { answered: room.answers.size, total: room.players.size, distribution: q.options.map(o => {
    const count = [...room.answers.values()].filter(a => a.optionId === o.id).length;
    return { id: o.id, text: o.text, count, percent: room.players.size ? Math.round(count / room.players.size * 100) : 0 };
  }) };
}
function finishQuestion(room) {
  if (room.phase !== "question") return;
  if (room.timer) clearTimeout(room.timer);
  room.timer = null;
  room.phase = "results";
  const q = room.quiz.questions[room.questionIndex];
  const stats = progress(room);
  for (const [id, answer] of room.answers) {
    const player = room.players.get(id);
    if (player && answer.optionId === q.correctAnswer) {
      player.correct++;
      const elapsed = Math.max(0, answer.at - room.startedAt);
      player.score += 1000 + Math.max(0, Math.round((q.seconds * 1000 - elapsed) / 2));
    }
  }
  const result = { correctAnswer: q.correctAnswer, distribution: stats.distribution, answered: room.answers.size, total: room.players.size, leaderboard: leaderboard(room) };
  io.to(room.hostId).emit("host:results", result);
  io.to(room.pin).emit("player:results", result);
}
function sendQuestion(room) {
  if (room.timer) clearTimeout(room.timer);
  room.phase = "question";
  room.answers.clear();
  room.startedAt = Date.now();
  const q = room.quiz.questions[room.questionIndex];
  const safe = { index: room.questionIndex, total: room.quiz.questions.length, text: q.text, seconds: q.seconds, options: q.options };
  io.to(room.hostId).emit("host:question", { ...safe, players: room.players.size });
  io.to(room.pin).emit("player:question", safe);
  io.to(room.hostId).emit("host:progress", progress(room));
  room.timer = setTimeout(() => finishQuestion(room), q.seconds * 1000);
}

io.on("connection", socket => {
  socket.on("host:create-room", (payload = {}, reply = () => {}) => {
    const quiz = quizzes.get(String(payload.quizId || ""));
    if (!quiz) return reply({ error: "That quiz is unavailable. Refresh and try again." });
    const pin = makePin();
    const room = { pin, hostId: socket.id, quiz, players: new Map(), answers: new Map(), questionIndex: -1, phase: "lobby", timer: null };
    rooms.set(pin, room);
    socket.join(pin);
    reply({ pin, title: quiz.title });
    socket.emit("host:lobby", { pin, title: quiz.title });
  });
  socket.on("player:join", (payload = {}, reply = () => {}) => {
    const pin = String(payload.pin || "").trim();
    const room = rooms.get(pin);
    const name = String(payload.name || "").trim().slice(0, 20);
    if (!/^\d{6}$/.test(pin) || !room) return reply({ error: "Room not found. Check the six-digit PIN." });
    if (!name) return reply({ error: "Enter your nickname first." });
    if (room.phase !== "lobby") return reply({ error: "This game has already started or finished." });
    if ([...room.players.values()].some(p => p.name.toLowerCase() === name.toLowerCase())) return reply({ error: "That nickname is already taken in this room." });
    room.players.set(socket.id, { name, score: 0, correct: 0 });
    socket.join(pin);
    reply({ success: true, pin, name });
    io.to(room.hostId).emit("host:players", [...room.players.values()].map(p => p.name));
  });
  socket.on("host:start", (payload = {}) => {
    const room = rooms.get(String(payload.pin || ""));
    if (!room || room.hostId !== socket.id || room.phase !== "lobby" || !room.players.size) return;
    room.questionIndex = 0;
    sendQuestion(room);
  });
  socket.on("player:answer", (payload = {}, reply = () => {}) => {
    const room = rooms.get(String(payload.pin || ""));
    if (!room || room.phase !== "question" || !room.players.has(socket.id)) return reply({ error: "This question is no longer open." });
    if (room.answers.has(socket.id)) return reply({ error: "Your answer is already locked." });
    const optionId = String(payload.optionId || "");
    const q = room.quiz.questions[room.questionIndex];
    if (!q.options.some(o => o.id === optionId)) return reply({ error: "That answer is not valid." });
    room.answers.set(socket.id, { optionId, at: Date.now() });
    reply({ success: true });
    io.to(room.hostId).emit("host:progress", progress(room));
    if (room.answers.size >= room.players.size) finishQuestion(room);
  });
  socket.on("host:next", (payload = {}) => {
    const room = rooms.get(String(payload.pin || ""));
    if (!room || room.hostId !== socket.id || room.phase !== "results") return;
    if (room.questionIndex + 1 >= room.quiz.questions.length) {
      room.phase = "finished";
      const final = { leaderboard: leaderboard(room) };
      io.to(room.hostId).emit("host:finished", final);
      io.to(room.pin).emit("player:finished", final);
      return;
    }
    room.questionIndex++;
    sendQuestion(room);
  });
  socket.on("host:end-room", (payload = {}) => {
    const room = rooms.get(String(payload.pin || ""));
    if (!room || room.hostId !== socket.id) return;
    if (room.timer) clearTimeout(room.timer);
    io.to(room.pin).emit("room:closed");
    rooms.delete(room.pin);
  });
  socket.on("disconnect", () => {
    for (const [pin, room] of rooms) {
      if (room.hostId === socket.id) {
        if (room.timer) clearTimeout(room.timer);
        io.to(pin).emit("room:closed");
        rooms.delete(pin);
      } else if (room.players.delete(socket.id)) {
        room.answers.delete(socket.id);
        if (room.phase === "lobby") io.to(room.hostId).emit("host:players", [...room.players.values()].map(p => p.name));
      }
    }
  });
});
server.listen(PORT, "0.0.0.0", () => console.log("R15quiz Online listening on port " + PORT));