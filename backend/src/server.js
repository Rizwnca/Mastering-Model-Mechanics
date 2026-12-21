require('dotenv').config();

const mongoose = require('mongoose');
const createApp = require('./app');

async function start() {
  const { MONGODB_URI, JWT_SECRET } = process.env;

  if (!MONGODB_URI) {
    throw new Error('MONGODB_URI is required');
  }
  if (!JWT_SECRET || JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be set to a secret of at least 32 characters');
  }

  await mongoose.connect(MONGODB_URI);

  const port = Number(process.env.PORT) || 3000;
  return createApp().listen(port, () => {
    console.log(`Task API listening on port ${port}`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Task API failed to start:', error.message);
    process.exitCode = 1;
  });
}

module.exports = start;