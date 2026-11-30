"""Hold the deploy workspace lock until the wrapper and its children exit."""

import fcntl
import os
from pathlib import Path
import stat
import sys


def main():
    worktree, command, *arguments = sys.argv[1:]
    lock = Path(f"{worktree}.lock")
    try:
        lock.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(lock, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise OSError("expected a regular lock file")
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            owner = os.read(fd, 32).decode("ascii", errors="replace").strip()
            print(f"❌ Deploy workspace is busy (pid={owner or '?'}, lock={lock})", file=sys.stderr)
            return 1

        owner = f"{os.getpid()}\n".encode("ascii")
        os.write(fd, owner)
        os.ftruncate(fd, len(owner))
        os.set_inheritable(fd, True)
        os.environ["MT_DEPLOY_WORKTREE_LOCK"] = worktree
        os.execv(command, [command, *arguments])
    except OSError as error:
        print(f"❌ Cannot acquire or run with deploy workspace lock {lock}: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
