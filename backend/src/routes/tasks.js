const express = require('express');
const mongoose = require('mongoose');
const requireAuth = require('../middleware/requireAuth');

const allowedFields = new Set(['title', 'description', 'status']);
const allowedStatuses = new Set(['todo', 'in-progress', 'completed']);

function validateUpdate(body) {
  if (
    body === null ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(body))
  ) {
    return { error: 'Request body must be an object' };
  }

  const keys = Object.keys(body);
  if (keys.length === 0) {
    return { error: 'Provide at least one field to update' };
  }

  if (keys.some((key) => !allowedFields.has(key))) {
    return { error: 'Request contains unsupported fields' };
  }

  const updates = {};

  if (Object.hasOwn(body, 'title')) {
    if (typeof body.title !== 'string') {
      return { error: 'Title must be a string' };
    }

    const title = body.title.trim();
    if (title.length === 0 || title.length > 200) {
      return { error: 'Title must be 1 to 200 characters' };
    }
    updates.title = title;
  }

  if (Object.hasOwn(body, 'description')) {
    if (typeof body.description !== 'string' || body.description.length > 5000) {
      return { error: 'Description must be a string of at most 5000 characters' };
    }
    updates.description = body.description;
  }

  if (Object.hasOwn(body, 'status')) {
    if (typeof body.status !== 'string' || !allowedStatuses.has(body.status)) {
      return { error: 'Invalid task status' };
    }
    updates.status = body.status;
  }

  return { updates };
}

function createTaskRouter({ TaskModel, authenticate = requireAuth }) {
  if (!TaskModel) {
    throw new TypeError('TaskModel is required');
  }

  const router = express.Router();

  router.patch('/:id', authenticate, async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isObjectIdOrHexString(id)) {
        return res.status(400).json({ error: 'Invalid task ID' });
      }

      const userId = req.user?.id;
      if (!mongoose.isObjectIdOrHexString(userId)) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { updates, error } = validateUpdate(req.body);
      if (error) {
        return res.status(400).json({ error });
      }

      const task = await TaskModel.findOneAndUpdate(
        { _id: id, createdBy: userId },
        { $set: updates },
        {
          new: true,
          runValidators: true,
          projection: {
            title: 1,
            description: 1,
            status: 1,
            createdBy: 1,
            updatedAt: 1,
          },
        }
      );

      if (!task) {
        return res.status(404).json({ error: 'Task not found' });
      }

      return res.status(200).json({ task });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

module.exports = createTaskRouter;
module.exports.validateUpdate = validateUpdate;