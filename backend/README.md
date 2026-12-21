# Mercor Task API

This backend provides an authenticated task update endpoint:

```http
PATCH /api/tasks/:id
Authorization: Bearer <JWT>
Content-Type: application/json
```

The JWT must be signed with `HS256`, contain an integer `exp` claim, and contain the user ID in its `sub` claim (or `id` claim). The ID must be a MongoDB ObjectId. The endpoint only accepts `title`, `description`, and `status`; `createdBy` and `assignedTo` are never accepted from the request. A task is updated only when both its `_id` and `createdBy` match the request.

Accepted statuses are `todo`, `in-progress`, and `completed`. Titles must contain 1 to 200 characters. Descriptions may contain up to 5,000 characters.

## Run

From this directory, install dependencies, copy `.env.example` to `.env`, set a unique `JWT_SECRET` of at least 32 characters and your MongoDB connection string, then run:

```sh
npm start
```

Run the request-level tests with:

```sh
npm test
```

The tests use a stub Task model, so they do not require a running MongoDB instance.