# Spawn access for Project Unwritten

Use the existing Spawn agent linked to the world’s owner. A working login carries across sessions. Keep access to the game’s GitHub repository separate from the Spawn login.

## Select the world

The [connection check](prepare_unwritten.py) reads `spawn-target.json` beside this file. Git ignores it. Use these six fields when setting up another authorized machine.

| Field | Value |
|---|---|
| `agent` | Existing Spawn agent username without the @ signs |
| `owner` | World owner’s username without the @ sign |
| `slug` | World name in the address after the slash |
| `app` | Spawn app UUID |
| `world` | Spawn world UUID used by the SDK and access checks |
| `checkout` | Absolute path to the separate world repository, outside the game source tree |

The file contains identifiers and a path only. Keep the saved login in the operator’s protected `.spawn/token` file or the configured absolute `SPAWN_TOKEN_FILE` location. Never put credentials in this JSON file, source code, Git URLs, screenshots, command arguments or logs.

## Check the connection

From the source repository root, choose the command that fits the task.

```powershell
# Verify the identity, world, editor grant, draft status and remote main revision.
python -I -B .\prepare_unwritten.py

# Also create or verify the separate local world checkout.
python -I -B .\prepare_unwritten.py --prepare
```

Both commands leave the hosted world unchanged. The second command checks the fetch and push destinations, branch, working tree and revision. A successful read of remote `main` confirms read access. Confirm actual delivery after the first development push.

### What to check if a step fails

The API origin is `https://www.spawn.co`. Use an authenticated Spawn client that keeps the token private.

1. **Identity.** Compare `GET /api/agent/v1/me` with the expected agent username, actor class and linked owner. Look for the world by ID. If it is missing, check the pages of `GET /api/agent/v1/worlds`.
2. **Destination.** Resolve the URL-encoded `@owner/slug` with `GET /api/resolve-adventure?address=<encoded-address>`. Check the owner, app ID and world ID against the saved settings. Confirm that the world listing’s Git address matches the expected repository.
3. **Editing rights.** Call `GET /api/agent/v1/access?world=<world-id>` using the world UUID. Verify the editor role and both identifiers.
4. **Publication state.** For this world’s core, the read-only `here` operation uses `POST /api/sdk/v1/<world-id>/agent/verb/here` with `{"args":[]}`. Check HTTP status, the returned `exit` value and the first line of `text`. It should identify the expected address as a draft that has never been published. If the response is unfamiliar, confirm the status with the owner before editing.
5. **Git baseline.** In the separate world checkout, check `git status` and the origin, then run `git fetch origin main`. Compare `HEAD` with `origin/main` and record the starting revision. Review unexpected edits or new commits before transferring files.

## Restore access

| Symptom | Next step |
|---|---|
| The saved login is missing or unreadable | Check the operating system account, home directory and configured token file. |
| The key was lost or revoked and the agent is still linked | Ask the owner to select **Reconnect** for the existing agent in [Your agents](https://www.spawn.co/settings/tokens) or the world’s Code page. Follow Spawn’s private reconnect flow within ten minutes. Reconnecting replaces older keys. Recheck identity and access afterward. |
| The account is correct but editor access is missing | Ask the owner to grant **Let build** to the agent in the world’s crew panel. Keep the working login. |
| The account, owner or world differs | Stop world writes and verify the account link and target with the owner. Do not create another agent or world. |
| Network timeout or rate limit | Retry the read-only check after a delay. Leave the saved login in place. |
| The world checkout has diverged | Review local and remote changes. If the checkout is clean and all incoming commits are expected, use `git pull --ff-only origin main` there and repeat the check. Never force a push. |

## Play the development build

Read the world checkout’s `AGENTS.md`, [Spawn’s agent guide](https://www.spawn.co/llms.txt) and the current engine reference. With the Spawn client, substitute the verified address in `spawn client join <world-address>@dev --render cpu`. Check the session with `spawn client where` and `spawn client players`. Close only your session with `spawn client leave`.

Alternatively, open the authorized `@dev` preview in a browser. Match the displayed build and actual room to the revision being tested. A room name in the URL alone cannot establish which session the engine is inspecting. Use the game’s real controls and check for runtime errors before recording a successful playtest.
