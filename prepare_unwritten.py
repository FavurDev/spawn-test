"""Owner-side startup check for Unwritten. No pushes, account changes, or launches."""
import argparse
from datetime import datetime, timezone
import http.client
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from urllib.parse import quote
from uuid import UUID

ROOT = Path(__file__).resolve().parent
try:
    cfg = json.loads((ROOT / "spawn-target.json").read_text(encoding="utf-8-sig"))
    AGENT, OWNER, SLUG = cfg["agent"], cfg["owner"], cfg["slug"]
    APP, WORLD = str(UUID(cfg["app"])), str(UUID(cfg["world"]))
    CHECKOUT = Path(cfg["checkout"])
    if not all(re.fullmatch(r"[a-z0-9_-]+", item) for item in (AGENT, OWNER, SLUG)):
        raise ValueError
    if (not CHECKOUT.is_absolute() or CHECKOUT.resolve().is_relative_to(ROOT)
            or ROOT.is_relative_to(CHECKOUT.resolve())):
        raise ValueError
except (KeyError, ValueError, TypeError, AttributeError, OSError):
    sys.exit("Missing or invalid spawn-target.json. See README.md.")
ADDRESS = f"@{OWNER}/{SLUG}"
URL = f"https://git.spawn.co/{ADDRESS}.git"
# Git for Windows runs this fixed helper in its own shell. It only answers
# a credential request for this repository. The saved config has no token.
HELPER = """!f() {
  [ "$1" = get ] && [ ! -t 1 ] || return 0
  p= h= r=
  while IFS= read -r line && [ -n "$line" ]; do
    case "$line" in
      protocol=*) p=${line#protocol=} ;;
      host=*) h=${line#host=} ;;
      path=*) r=${line#path=} ;;
    esac
  done
  [ "$p/$h/$r" = 'https/git.spawn.co/__ADDRESS__.git' ] || return 1
  v=${SPAWN_TOKEN:-$(cat "${SPAWN_TOKEN_FILE:-$HOME/.spawn/token}")} || return 1
  case "$v" in *[!A-Za-z0-9._-]*) return 1 ;; sak_?*) ;; *) return 1 ;; esac
  printf 'username=__AGENT__\\npassword=%s\\n' "$v"
}; f""".replace("__ADDRESS__", ADDRESS).replace("__AGENT__", AGENT)
CONFIG = [
    "credential.helper=", "credential.useHttpPath=true", "credential.helper=" + HELPER,
    "http.followRedirects=false", "http.proactiveAuth=basic",
]


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def saved_login():
    value = os.environ.get("SPAWN_TOKEN")
    if not value:
        path = Path(os.environ.get("SPAWN_TOKEN_FILE") or Path.home() / ".spawn" / "token")
        require(path.is_absolute(), "Use an absolute operator token path.")
        try:
            value = path.read_text(encoding="utf-8").strip()
        except OSError:
            raise RuntimeError("Saved login unavailable. Check Windows account and file access.") from None
    require(re.fullmatch(r"sak_[A-Za-z0-9._-]+", value), "Unexpected saved login format.")
    return value


def api(path, token, body=None):
    conn = http.client.HTTPSConnection("www.spawn.co", timeout=30)
    try:
        headers = {"Authorization": "Bearer " + token, "Accept": "application/json"}
        if body is not None:
            headers["Content-Type"] = "application/json"
        conn.request("GET" if body is None else "POST", path,
                     None if body is None else json.dumps(body), headers)
        response = conn.getresponse()
        require(response.status == 200, f"HTTP {response.status} on {path}. Check spawn_auth.md.")
        data = json.loads(response.read())
        require(isinstance(data, dict), "Unexpected Spawn response.")
        return data
    finally:
        conn.close()


def check_api():
    token = saved_login()
    me = api("/api/agent/v1/me", token)
    require((me.get("actorClass"), me.get("username"), me.get("linkedTo")) ==
            ("agent", AGENT, OWNER), "Wrong agent or owner link. Stop before editing.")
    print("Agent and owner match.")
    resolved = api("/api/resolve-adventure?address=" + quote(ADDRESS, safe=""), token).get("result") or {}
    require((resolved.get("username"), resolved.get("appId"), resolved.get("worldId")) ==
            (OWNER, APP, WORLD), "Owner, app or world mismatch.")
    access = api("/api/agent/v1/access?world=" + WORLD, token)
    world = access.get("world") or {}
    require((world.get("id"), world.get("appId")) == (WORLD, APP), "Access response target mismatch.")
    require(access.get("role") == "editor", "Editor access unconfirmed. Check Let build for this agent.")
    entries = me.get("worlds") or []
    if not any(w.get("worldId") == WORLD for w in entries):
        entries = api("/api/agent/v1/worlds", token).get("worlds") or []
    row = next((w for w in entries if w.get("worldId") == WORLD), None)
    require(row and row.get("appId") == APP and row.get("git") == URL,
            "Git target not confirmed. Check the world's current listing and pagination.")
    here = api("/api/sdk/v1/" + WORLD + "/agent/verb/here", token, {"args": []})
    first = (here.get("text") or "").partition("\n")[0]
    require(here.get("exit") == 0 and re.search(re.escape(ADDRESS) + r"\s+draft\s+·\s+never published\b", first),
            "Draft status unconfirmed. Review the current world in Spawn before editing.")
    print("Spawn target matches both IDs. Editor access and never-published draft confirmed.")


def git(args, cwd=None):
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
    env["GIT_TERMINAL_PROMPT"] = "0"
    env["GCM_INTERACTIVE"] = "never"
    result = subprocess.run(["git", "--no-optional-locks", *args], cwd=cwd, env=env,
                            capture_output=True, stdin=subprocess.DEVNULL, timeout=120)
    require(result.returncode == 0, "Git operation failed. Check Git for Windows, access and network. "
            "No push attempted. Inspect any partial clone before retrying.")
    return result.stdout.decode("utf-8", "replace").strip()


def check_remote():
    config = [part for value in CONFIG for part in ("-c", value)]
    line = git([*config, "ls-remote", "--exit-code", URL, "refs/heads/main"])
    require(re.fullmatch(r"[0-9a-f]{40,64}\s+refs/heads/main", line), "No unique main revision.")
    head = line.split()[0]
    print("Authenticated read of remote main:", head)
    return head


def prepare(path, head):
    require(not path.is_symlink() and not getattr(path, "is_junction", lambda: False)(),
            "Unexpected checkout link. Leave it untouched.")
    if not path.exists():
        options = [part for value in [*CONFIG, "remote.origin.fetch=+refs/notes/*:refs/notes/*"]
                   for part in ("--config", value)]
        git(["clone", "--branch", "main", *options, URL, str(path)])
    require((path / ".git").is_dir(), "Destination occupied. No files replaced.")
    for push in ([], ["--push"]):
        require(git(["remote", "get-url", *push, "--all", "origin"], path) == URL, "Unexpected remote.")
    require(git(["config", "--local", "--get-all", "credential.helper"], path) == HELPER,
            "Unexpected helper. Use a dedicated clean checkout.")
    require(git(["branch", "--show-current"], path) == "main" and git(["rev-parse", "HEAD"], path) == head
            and not git(["status", "--porcelain"], path),
            "Existing checkout has edits, a different branch or a different revision. Review before continuing.")
    print("Ready for the new run:", path)


def write_launch_copy(head):
    template = Path(__file__).with_name("unwritten_spawn_typescript.md")
    source = template.read_text(encoding="utf-8")
    marker = "### Confirm access before development delivery"
    require(source.count(marker) == 1 and "https://github.com/FavurDev/spawn-test.git" in source,
            "Unexpected SOW target or version. Review the file before starting.")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    receipt = (
        f"**Operator preflight at {now}.** The startup check authenticated agent `{AGENT}` linked to "
        f"`{OWNER}`, resolved `{ADDRESS}` to app `{APP}` and world `{WORLD}`, verified editor access and "
        "confirmed a never-published draft through the read-only here verb. The dedicated checkout was clean "
        f"on main at remote revision `{head}`. Both world origin URLs matched `{URL}`. "
        f"Use `{CHECKOUT}` for Spawn, with preview `https://www.spawn.co/{ADDRESS}@dev`. "
        "Keep this local receipt and its target identifiers out of the public GitHub repository. "
        "This establishes a starting point only. Check for drift before each push. "
        "Git writes, rendering and play still require in-run evidence.\n\n"
    )
    with tempfile.NamedTemporaryFile(mode="w", dir=ROOT, encoding="utf-8", prefix=".launch-", suffix=".md",
                                     delete=False) as output:
        output.write(source.replace(marker, receipt + marker))
    print("LaunchSpec=" + output.name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepare", action="store_true", help="Also create or verify the dedicated local checkout.")
    parser.add_argument("--launch-copy", action="store_true", help="Prepare and write a temporary SOW with a safe receipt.")
    args = parser.parse_args()
    check_api()
    head = check_remote()
    if args.prepare or args.launch_copy:
        prepare(CHECKOUT, head)
    if args.launch_copy:
        write_launch_copy(head)


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        print("Stopped:", error, file=sys.stderr)
        sys.exit(1)
    except Exception as error:
        print("Stopped:", type(error).__name__, "during preflight. No credentials displayed.", file=sys.stderr)
        sys.exit(1)
