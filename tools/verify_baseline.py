"""Verify the v4 export and optionally its bundled iPhone copy, without running JS."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
TREE = "6bf2da56815da0a2497de33f0f74763fef15ac95"
ORIGINAL = ".gitignore .openai assets dist package-lock.json package.json scripts src tests tsconfig.json"


def check(ok, message):
    if not ok:
        raise SystemExit(f"FAIL: {message}")


def object_id(kind, data):
    return hashlib.sha1(f"{kind} {len(data)}\0".encode() + data).hexdigest()


def git(*args):
    return subprocess.check_output(
        ["git", *args], cwd=ROOT,
        env=dict(os.environ, GIT_NO_LAZY_FETCH="1", GIT_NO_REPLACE_OBJECTS="1"),
    )


def verify_files():
    # Reconstruct the original root using Git's canonical order. Also works
    # in shallow clones without the initial commit or its root tree object.
    tree = bytearray()
    for row in git("ls-tree", "-z", "HEAD", "--", *ORIGINAL.split()).split(b"\0")[:-1]:
        header, name = row.split(b"\t")
        mode, _, oid = header.split()
        tree += mode.lstrip(b"0") + b" " + name + b"\0" + bytes.fromhex(oid.decode())
    check(object_id("tree", tree) == TREE, "the original v4 paths in HEAD have changed")

    rows = git("ls-tree", "-r", "HEAD", "--", *ORIGINAL.split()).decode().splitlines()
    check(len(rows) == 73, "expected 73 original files")
    dist = {}
    for row in rows:
        header, name = row.split("\t")
        mode, kind, oid = header.split()
        path = ROOT
        for part in Path(name).parts:
            path /= part
            check(not path.is_symlink(), f"symlink: {name}")
        check(mode == "100644" and kind == "blob" and path.is_file(), name)
        check(not path.stat().st_mode & 0o111, f"executable: {name}")
        data = path.read_bytes()
        check(object_id("blob", data) == oid, f"changed: {name}")
        if name.startswith("dist/"):
            dist[name[5:]] = data
    check(len(dist) == 36, "expected 36 dist files")
    print("OK: 73 original files, including all 36 dist files")
    return dist


def block(text, start):
    """Read a bracketed array or object from the pinned v4 data literals."""
    opening = text[start]
    closing = {"[": "]", "{": "}"}[opening]
    depth = 0
    for token in re.finditer(r'"(?:[^"\\]|\\.)*"|//[^\n]*|/\*.*?\*/|[{}\[\]]', text[start:], re.S):
        depth += (token[0] == opening) - (token[0] == closing)
        if depth == 0:
            return text[start:start + token.end()]
    raise SystemExit("FAIL: incomplete v4 literal")


def modes(text, ids):
    result = {}
    for exercise_id in ids:
        match = re.search(r'\{\s*id:\s*"' + exercise_id + '"', text)
        check(match, f"missing exercise: {exercise_id}")
        exercise = block(text, match.start())

        def options(key):
            field = re.search(key + r":\s*\[", exercise)
            if not field:
                return {"": exercise}
            array = block(exercise, field.end() - 1)
            return {m[1]: block(array, m.start()) for m in re.finditer(r'\{\s*id:\s*"(\w+)"', array)}

        executions = options("executions")
        for variant, entry in options("variants").items():
            note = re.search(r'\bnote:\s*"([^"]+)"', entry)
            check(note, f"missing note: {exercise_id} {variant}")
            by_execution = re.search(r'notesByExecution:\s*\{([^}]+)\}', entry)
            overrides = dict(re.findall(r'(\w+):\s*"([^"]+)"', by_execution[1])) if by_execution else {}
            for execution in executions:
                result[exercise_id, variant, execution] = overrides.get(execution, note[1])
    return result


def verify_data(dist):
    def source(name):
        return (ROOT / "src" / name).read_text(encoding="utf-8")

    ids = re.findall(r'"([a-z_]+)"', source("exercise-types.ts").split(";")[0])
    thumbs = {Path(p).stem for p in dist if p.startswith("thumbs/") and p.endswith(".png")}
    check(len(ids) == len(thumbs) == 28 and set(ids) == thumbs, "exercise IDs / thumbnails")
    js = re.sub(r"\\u([\da-fA-F]{4})|\\x([\da-fA-F]{2})",
                lambda m: chr(int(m[1] or m[2], 16)), dist["app.js"].decode())
    catalog = "\n".join(map(source, ["exercises.ts", "back-data.ts", "upper-data.ts", "legs-data.ts"]))
    notes = modes(catalog, ids)
    check(len(notes) == len(set(notes.values())) == 67 and notes == modes(js, ids), "technique notes")
    print("OK: 28 exercises and thumbnails, 67 modes with matching notes")

    muscles = json.loads(source("muscles.json"))
    anatomy = set(re.findall(r"^\s*(\w+): muscle\(", source("anatomy.ts"), re.M))
    check(len(muscles) == 206 and len(anatomy) == 103, "anatomy counts")
    check({(m["base"], m["side"]) for m in muscles} ==
          {(key, side) for key in anatomy for side in ("left", "right")}, "muscle pairs")
    # The minifier elides object-key quotes and zeroes before decimal points.
    literal = block(js, js.index('[{id:"rectus_abdominis_r"'))
    quoted = re.sub(r"([{,])(\w+):", r'\1"\2":', literal)
    check(json.loads(re.sub(r"([,\[]-?)\.(\d)", r"\g<1>0.\2", quoted)) == muscles, "muscle data")
    print("OK: 206 muscle records, 103 anatomical pairs")


def verify_app(app, dist):
    folder = app / "dist"
    check(folder.is_dir() and not folder.is_symlink(), "missing or symlinked .app/dist")
    files = {}
    for path in folder.rglob("*"):
        check(not path.is_symlink(), f"symlink: {path}")
        if not path.is_dir():
            files[path.relative_to(folder).as_posix()] = path
    check(files.keys() == dist.keys(), f"unexpected or missing files: {sorted(files.keys() ^ dist.keys())}")
    for name, path in files.items():
        check(path.is_file() and path.read_bytes() == dist[name], f"changed .app/dist/{name}")
    print("OK: .app/dist matches v4 byte for byte (36 files)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--app", type=Path, help="path to the built .app directory")
    args = parser.parse_args()
    original_dist = verify_files()
    verify_data(original_dist)
    if args.app:
        verify_app(args.app, original_dist)
