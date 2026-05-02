// =============================================
// Smart Queue Management System - Server
// =============================================

const express = require('express');
const path = require('path');

const app = express();
const PORT = 3000;

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// =============================================
// IN-MEMORY DATABASE
// =============================================

let queues = [];
let queueIdCounter = 1;
let tokenCounters = {}; // tracks token numbers per queue

// Seed some example queues
queues.push({
  id: queueIdCounter++,
  name: 'General Consultation',
  description: 'Doctor consultation for general health issues',
  createdBy: 'Admin',
  createdAt: new Date().toISOString(),
  users: [],
  servedCount: 0,
  ongoingUser: null   // user currently being served (status: "serving")
});

queues.push({
  id: queueIdCounter++,
  name: 'Bank Teller',
  description: 'Cash deposits, withdrawals, and account queries',
  createdBy: 'Admin',
  createdAt: new Date().toISOString(),
  users: [],
  servedCount: 0,
  ongoingUser: null
});

tokenCounters[1] = 1;
tokenCounters[2] = 1;

// =============================================
// HELPER FUNCTIONS
// =============================================

// Find queue by ID
function findQueue(id) {
  return queues.find(q => q.id === parseInt(id));
}

// Calculate estimated wait time (5 min per person ahead)
function calcWaitTime(peopleAhead) {
  return peopleAhead * 5;
}

// =============================================
// API ROUTES
// =============================================

// GET all queues
app.get('/queues', (req, res) => {
  // Return queues with summary info (no sensitive data)
  const summary = queues.map(q => ({
    id: q.id,
    name: q.name,
    description: q.description,
    createdBy: q.createdBy,
    createdAt: q.createdAt,
    totalInQueue: q.users.length,
    servedCount: q.servedCount,
    estimatedWait: calcWaitTime(q.users.length)
  }));
  res.json({ success: true, queues: summary });
});

// GET single queue details
app.get('/queues/:id', (req, res) => {
  const queue = findQueue(req.params.id);
  if (!queue) return res.status(404).json({ success: false, message: 'Queue not found' });

  res.json({
    success: true,
    queue: {
      ...queue,
      estimatedWait: calcWaitTime(queue.users.length)
    }
  });
});

// POST create a new queue (Admin only)
app.post('/queues', (req, res) => {
  const { name, description, createdBy } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, message: 'Queue name is required' });
  }

  const newQueue = {
    id: queueIdCounter,
    name: name.trim(),
    description: description ? description.trim() : '',
    createdBy: createdBy || 'Admin',
    createdAt: new Date().toISOString(),
    users: [],
    servedCount: 0,
    ongoingUser: null  // tracks the user currently being served
  };

  tokenCounters[queueIdCounter] = 1;
  queueIdCounter++;
  queues.push(newQueue);

  res.status(201).json({ success: true, queue: newQueue });
});

// POST join a queue (User)
app.post('/queues/:id/join', (req, res) => {
  const queue = findQueue(req.params.id);
  if (!queue) return res.status(404).json({ success: false, message: 'Queue not found' });

  const { userName } = req.body;
  if (!userName || !userName.trim()) {
    return res.status(400).json({ success: false, message: 'User name is required' });
  }

  // Check if user already in this queue
  const alreadyJoined = queue.users.find(u => u.userName === userName.trim());
  if (alreadyJoined) {
    return res.status(400).json({
      success: false,
      message: 'You are already in this queue',
      token: alreadyJoined
    });
  }

  // Assign token
  const token = tokenCounters[queue.id]++;
  const userEntry = {
    token,
    userName: userName.trim(),
    joinedAt: new Date().toISOString(),
    position: queue.users.length + 1
  };

  queue.users.push(userEntry);

  // Recalculate positions
  queue.users.forEach((u, i) => { u.position = i + 1; });

  const peopleAhead = userEntry.position - 1;

  res.json({
    success: true,
    token: userEntry.token,
    position: userEntry.position,
    peopleAhead,
    estimatedWait: calcWaitTime(peopleAhead)
  });
});

// GET user's position in a queue
app.get('/queues/:id/status', (req, res) => {
  const queue = findQueue(req.params.id);
  if (!queue) return res.status(404).json({ success: false, message: 'Queue not found' });

  const { userName } = req.query;
  if (!userName) return res.status(400).json({ success: false, message: 'userName required' });

  // Check if this user is the ongoing/serving user
  if (queue.ongoingUser && queue.ongoingUser.userName === userName) {
    return res.json({
      success: true,
      inQueue: true,
      isServing: true,
      token: queue.ongoingUser.token,
      position: 0,
      peopleAhead: 0,
      estimatedWait: 0
    });
  }

  const userEntry = queue.users.find(u => u.userName === userName);
  if (!userEntry) {
    return res.json({ success: true, inQueue: false, isServing: false });
  }

  const peopleAhead = userEntry.position - 1;
  const isNext = userEntry.position === 1; // position 1 = next up after ongoing

  res.json({
    success: true,
    inQueue: true,
    isServing: false,
    isNext,
    token: userEntry.token,
    position: userEntry.position,
    peopleAhead,
    estimatedWait: calcWaitTime(peopleAhead)
  });
});

// POST ongoing — mark first user as currently being served (Admin)
// This does NOT remove them yet — just flags them as "serving"
app.post('/queues/:id/ongoing', (req, res) => {
  const queue = findQueue(req.params.id);
  if (!queue) return res.status(404).json({ success: false, message: 'Queue not found' });

  if (queue.ongoingUser) {
    return res.status(400).json({ success: false, message: `${queue.ongoingUser.userName} is already being served. Click "Done" first.` });
  }

  if (queue.users.length === 0) {
    return res.status(400).json({ success: false, message: 'Queue is empty' });
  }

  // Pull first user out of the queue array and set as ongoingUser
  const user = queue.users.shift();
  user.status = 'serving';
  user.serveStartedAt = new Date().toISOString();
  queue.ongoingUser = user;

  // Recalculate positions for remaining users
  queue.users.forEach((u, i) => { u.position = i + 1; });

  res.json({ success: true, ongoingUser: queue.ongoingUser, remaining: queue.users.length });
});

// POST next/done — finish serving the ongoing user, remove them completely (Admin)
app.post('/queues/:id/next', (req, res) => {
  const queue = findQueue(req.params.id);
  if (!queue) return res.status(404).json({ success: false, message: 'Queue not found' });

  // If there's an ongoing user, mark them as done (served)
  if (queue.ongoingUser) {
    const served = queue.ongoingUser;
    queue.ongoingUser = null;
    queue.servedCount++;
    return res.json({ success: true, served, remaining: queue.users.length });
  }

  // No ongoing user — serve directly from front of queue (fallback)
  if (queue.users.length === 0) {
    return res.status(400).json({ success: false, message: 'No one is being served and queue is empty' });
  }

  const served = queue.users.shift();
  queue.servedCount++;
  queue.users.forEach((u, i) => { u.position = i + 1; });

  res.json({ success: true, served, remaining: queue.users.length });
});

// POST skip — skip first user (move to back or remove)
app.post('/queues/:id/skip', (req, res) => {
  const queue = findQueue(req.params.id);
  if (!queue) return res.status(404).json({ success: false, message: 'Queue not found' });

  if (queue.users.length === 0) {
    return res.status(400).json({ success: false, message: 'Queue is empty' });
  }

  // Move first user to the end
  const skipped = queue.users.shift();
  skipped.skipped = true;
  queue.users.push(skipped);

  // Recalculate positions
  queue.users.forEach((u, i) => { u.position = i + 1; });

  res.json({ success: true, skipped, remaining: queue.users.length });
});

// POST remove a specific user from queue (Admin)
app.post('/queues/:id/remove', (req, res) => {
  const queue = findQueue(req.params.id);
  if (!queue) return res.status(404).json({ success: false, message: 'Queue not found' });

  const { token } = req.body;
  const idx = queue.users.findIndex(u => u.token === token);
  if (idx === -1) return res.status(404).json({ success: false, message: 'User not found in queue' });

  queue.users.splice(idx, 1);
  queue.users.forEach((u, i) => { u.position = i + 1; });

  res.json({ success: true, remaining: queue.users.length });
});

// DELETE a queue (Admin)
app.delete('/queues/:id', (req, res) => {
  const idx = queues.findIndex(q => q.id === parseInt(req.params.id));
  if (idx === -1) return res.status(404).json({ success: false, message: 'Queue not found' });

  queues.splice(idx, 1);
  res.json({ success: true, message: 'Queue deleted' });
});

// =============================================
// SERVE FRONTEND
// =============================================
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// =============================================
// START SERVER
// =============================================
app.listen(PORT, () => {
  console.log(`\n✅ Smart Queue Management System running!`);
  console.log(`🌐 Open: http://localhost:${PORT}\n`);
});
