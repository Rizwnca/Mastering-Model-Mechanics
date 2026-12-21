const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const createApp = require('../src/app');

const secret = 'test-secret-with-at-least-thirty-two-characters';
const userId = '507f1f77bcf86cd799439011';
const taskId = '507f191e810c19729de860ea';
process.env.JWT_SECRET = secret;

function makeToken(id = userId) {
  return jwt.sign({ sub: id }, secret, { algorithm: 'HS256', expiresIn: '5m' });
}

function setup({ result = null, record = null, failure } = {}) {
  const calls = [];
  const TaskModel = {
    async findOneAndUpdate(...args) {
      calls.push(args);
      if (failure) {
        throw failure;
      }
      if (record) {
        const [filter, update] = args;
        if (record._id !== filter._id || record.createdBy !== filter.createdBy) {
          return null;
        }
        Object.assign(record, update.$set);
        return record;
      }
      return result;
    },
  };

  return { app: createApp({ TaskModel }), calls };
}

function patch(app, body, id = taskId, authenticatedUserId = userId) {
  return request(app)
    .patch(`/api/tasks/${id}`)
    .set('Authorization', `Bearer ${makeToken(authenticatedUserId)}`)
    .send(body);
}

test('updates only allowlisted fields on a task owned by the authenticated user', async () => {
  const task = {
    _id: taskId,
    title: 'Updated title',
    status: 'in-progress',
    createdBy: userId,
  };
  const { app, calls } = setup({ result: task });

  const response = await patch(app, { title: ' Updated title ', status: 'in-progress' });

  assert.equal(response.status, 200);
  assert.deepEqual(calls[0][0], { _id: taskId, createdBy: userId });
  assert.deepEqual(calls[0][1], {
    $set: { title: 'Updated title', status: 'in-progress' },
  });
  assert.equal(calls[0][2].runValidators, true);
  assert.equal(response.body.task.title, 'Updated title');
});

test('returns 400 for malformed task IDs without querying the model', async () => {
  const { app, calls } = setup();

  const response = await patch(app, { title: 'Valid title' }, 'not-an-object-id');

  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test('rejects empty update bodies without querying the model', async () => {
  const { app, calls } = setup();

  const response = await patch(app, {});

  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test('rejects non-object JSON bodies without querying the model', async () => {
  const { app, calls } = setup();

  const response = await request(app)
    .patch(`/api/tasks/${taskId}`)
    .set('Authorization', `Bearer ${makeToken()}`)
    .set('Content-Type', 'application/json')
    .send('[]');

  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test('returns 400 for malformed JSON without querying the model', async () => {
  const { app, calls } = setup();

  const response = await request(app)
    .patch(`/api/tasks/${taskId}`)
    .set('Authorization', `Bearer ${makeToken()}`)
    .set('Content-Type', 'application/json')
    .send('{"title":');

  assert.equal(response.status, 400);
  assert.deepEqual(response.body, { error: 'Invalid JSON body' });
  assert.equal(calls.length, 0);
});

for (const [field, value] of [
  ['title', ''],
  ['title', ' \t '],
  ['title', 42],
  ['title', 'x'.repeat(201)],
  ['description', 42],
  ['description', 'x'.repeat(5001)],
  ['status', ''],
]) {
  test(`rejects invalid ${field} value ${typeof value === 'string' ? `(${value.length} chars)` : '(wrong type)'}`, async () => {
    const { app, calls } = setup();

    const response = await patch(app, { [field]: value });

    assert.equal(response.status, 400);
    assert.equal(calls.length, 0);
  });
}

test('allows an empty description so clients can clear it', async () => {
  const task = { _id: taskId, description: '', createdBy: userId };
  const { app, calls } = setup({ result: task });

  const response = await patch(app, { description: '' });

  assert.equal(response.status, 200);
  assert.deepEqual(calls[0][1], { $set: { description: '' } });
});

for (const field of ['createdBy', 'assignedTo']) {
  test(`rejects ${field} changes instead of passing them to MongoDB`, async () => {
    const { app, calls } = setup();

    const response = await patch(app, { [field]: '507f1f77bcf86cd799439012' });

    assert.equal(response.status, 400);
    assert.equal(calls.length, 0);
  });
}

test('rejects MongoDB update operators supplied in the request body', async () => {
  const { app, calls } = setup();

  const response = await patch(app, { $set: { status: 'completed' } });

  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test('rejects invalid status values', async () => {
  const { app, calls } = setup();

  const response = await patch(app, { status: 'archived' });

  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test('requires a valid bearer token', async () => {
  const { app, calls } = setup();

  const response = await request(app)
    .patch(`/api/tasks/${taskId}`)
    .send({ title: 'Updated title' });

  assert.equal(response.status, 401);
  assert.equal(calls.length, 0);
});

test('accepts the user ID from the id claim when sub is absent', async () => {
  const task = { _id: taskId, title: 'Updated title', createdBy: userId };
  const { app, calls } = setup({ result: task });
  const token = jwt.sign({ id: userId }, secret, {
    algorithm: 'HS256',
    expiresIn: '5m',
  });

  const response = await request(app)
    .patch(`/api/tasks/${taskId}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ title: 'Updated title' });

  assert.equal(response.status, 200);
  assert.deepEqual(calls[0][0], { _id: taskId, createdBy: userId });
});

test('rejects tokens signed with a different secret', async () => {
  const { app, calls } = setup();
  const invalidToken = jwt.sign(
    { sub: userId },
    'a-different-secret-with-at-least-thirty-two-characters',
    { algorithm: 'HS256', expiresIn: '5m' }
  );

  const response = await request(app)
    .patch(`/api/tasks/${taskId}`)
    .set('Authorization', `Bearer ${invalidToken}`)
    .send({ title: 'Updated title' });

  assert.equal(response.status, 401);
  assert.equal(calls.length, 0);
});

test('rejects expired tokens', async () => {
  const { app, calls } = setup();
  const expiredToken = jwt.sign(
    { sub: userId },
    secret,
    { algorithm: 'HS256', expiresIn: '-1s' }
  );

  const response = await request(app)
    .patch(`/api/tasks/${taskId}`)
    .set('Authorization', `Bearer ${expiredToken}`)
    .send({ title: 'Updated title' });

  assert.equal(response.status, 401);
  assert.equal(calls.length, 0);
});

test('rejects signed tokens without an expiration claim', async () => {
  const { app, calls } = setup();
  const tokenWithoutExpiry = jwt.sign({ sub: userId }, secret, { algorithm: 'HS256' });

  const response = await request(app)
    .patch(`/api/tasks/${taskId}`)
    .set('Authorization', `Bearer ${tokenWithoutExpiry}`)
    .send({ title: 'Updated title' });

  assert.equal(response.status, 401);
  assert.equal(calls.length, 0);
});

test('does not update an existing task owned by another user', async () => {
  const otherUserTask = {
    _id: taskId,
    title: 'Original title',
    status: 'todo',
    createdBy: '507f1f77bcf86cd799439012',
  };
  const { app, calls } = setup({ record: otherUserTask });

  const response = await patch(app, { title: 'Updated title' });

  assert.equal(response.status, 404);
  assert.deepEqual(response.body, { error: 'Task not found' });
  assert.deepEqual(calls[0][0], { _id: taskId, createdBy: userId });
  assert.equal(otherUserTask.title, 'Original title');
});

test('concurrent owner and non-owner requests update only for the owner', async () => {
  const otherUserId = '507f1f77bcf86cd799439012';
  const task = {
    _id: taskId,
    title: 'Original title',
    status: 'todo',
    createdBy: userId,
  };
  const { app, calls } = setup({ record: task });

  const [ownerResponse, otherUserResponse] = await Promise.all([
    patch(app, { title: 'Owner update' }, taskId, userId),
    patch(app, { title: 'Other user update' }, taskId, otherUserId),
  ]);

  assert.equal(ownerResponse.status, 200);
  assert.equal(otherUserResponse.status, 404);
  assert.equal(task.title, 'Owner update');
  assert.equal(calls.length, 2);
  assert.ok(calls.some(([filter]) => filter.createdBy === userId));
  assert.ok(calls.some(([filter]) => filter.createdBy === otherUserId));
});

test('returns 404 when the task does not exist', async () => {
  const { app } = setup({ result: null });

  const response = await patch(app, { title: 'Updated title' });

  assert.equal(response.status, 404);
  assert.deepEqual(response.body, { error: 'Task not found' });
});

test('hides unexpected database errors behind a generic 500 response', async () => {
  const { app } = setup({ failure: new Error('database connection details') });

  const response = await patch(app, { title: 'Updated title' });

  assert.equal(response.status, 500);
  assert.deepEqual(response.body, { error: 'Internal server error' });
});