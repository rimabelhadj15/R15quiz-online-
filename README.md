# R15quiz Online

**Create quizzes. Connect everyone. Crown the champion.**

R15quiz Online is a live multiplayer quiz platform. A host creates a quiz and opens a room; players join from their phones using a six-digit PIN. The host and players can be anywhere as long as they have an internet connection.

## Play online

- **Host:** open the deployed site and choose **Host a quiz**.
- **Players:** open the same site, choose **Join a game**, enter the six-digit PIN and a nickname.
- The host starts the game when everyone has joined.
- Each question has a timer. Answers lock after submission.
- Results show the answer distribution, correct answer, scores and final leaderboard.

## Run locally

Requirements: Node.js 18 or newer.

```bash
npm install
npm start
```

Open http://localhost:3000.

## Deploy to Render

This repository includes `render.yaml`.

1. Sign in to Render and choose **New → Blueprint**.
2. Connect this GitHub repository.
3. Review the `r15quiz-online` web service and deploy it.
4. Open the Render URL when the deployment is live.

The server exposes `/health` for deployment health checks.

## Features

- Responsive host dashboard and mobile player interface.
- Create quizzes with 2–4 answer options per question.
- Per-question timers (5–90 seconds).
- Six-digit live room PINs.
- Live player lobby and answer progress.
- Locked answers and automatic question results.
- Speed-based scoring and final leaderboard.
- Socket.IO real-time communication.

## Important storage note

The current version stores quizzes and active rooms in server memory. Quizzes and rooms are cleared whenever the server restarts or redeploys. Active games also end if the server restarts. Persistent quiz storage can be added later with a database.

## Project structure

```text
R15quiz-online/
├── public/
│   ├── css/style.css
│   ├── js/host.js
│   ├── js/player.js
│   ├── host.html
│   ├── index.html
│   └── player.html
├── server.js
├── package.json
├── render.yaml
└── README.md
```
