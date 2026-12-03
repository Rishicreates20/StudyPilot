The learner's details at a glance: avatar (with change-photo button), name in the display face, email, role and plan badges, sync status, a details grid and three headline stats that count up.

- `user` holds `name`, `email`, `avatar` (an Illustration name), `role` ("Class 10 student"), `plan`, `synced` (true / false — false shows "This device only"), `details` as `[label, value]` pairs (Goal, Daily time, Language, Joined) and `stats` as `[value, label]` pairs.
- Show only what the learner gave you; leave a detail out rather than writing "Not set".
- `onEdit` adds the pencil button that opens the edit form; `onEditPhoto` the camera on the avatar.
