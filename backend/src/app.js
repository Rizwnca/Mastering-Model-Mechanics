const express = require('express');
const Task = require('./models/Task');
const errorHandler = require('./middleware/errorHandler');
const requireAuth = require('./middleware/requireAuth');
const createTaskRouter = require('./routes/tasks');

function createApp({ TaskModel = Task, authenticate = requireAuth } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/tasks', createTaskRouter({ TaskModel, authenticate }));
  app.use((req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);

  return app;
}

module.exports = createApp;