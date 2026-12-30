"""client_files.py - THE CLIENT'S FILES, WITH A MARK MADE FROM WHAT IS IN THEM.

A browser that has a file asks "has this changed?" with the mark (ETag) it was given. Starlette makes the mark from the
file's date and size, and an update gives every file a new date, so after each update every device downloaded all of the
site's code again, about 7 MB for a dashboard, when a few files had changed. Here the mark is a hash of the bytes, so an
unchanged file is a 304 with no body.

WORKED OUT ONCE, when the server starts, in the read version.py already makes of every code file, so a start takes no
longer. Media keeps the date's mark: that read leaves it out, and a browser does not ask about a picture on every page.

A FILE CHANGED WHILE THE SERVER RUNS (somebody editing on their own computer) no longer has the date and size it was read
with, so it gets the date's mark, as before, and is picked up at the next load.
"""
from __future__ import annotations

from starlette.staticfiles import NotModifiedResponse, StaticFiles


class ClientFiles(StaticFiles):
    def __init__(self, *, directory: str, marks: dict, **kw):
        super().__init__(directory=directory, **kw)
        self.marks = marks          # version.py code_version fills it

    def file_response(self, full_path, stat_result, scope, status_code=200):
        kept = self.marks.get(str(full_path))
        if not kept or kept[:2] != (stat_result.st_mtime_ns, stat_result.st_size):
            return super().file_response(full_path, stat_result, scope, status_code)
        mark = f'"{kept[2]}"'
        asked = dict(scope.get("headers") or []).get(b"if-none-match")
        if asked is not None:
            # The mark alone decides. Starlette would go on to compare dates, and an update that puts an older file back
            # could then be told "not changed".
            scope = {**scope, "headers": [(k, v) for k, v in scope["headers"] if k not in (b"if-none-match", b"if-modified-since")]}
        response = super().file_response(full_path, stat_result, scope, status_code)
        response.headers["etag"] = mark
        if asked is not None:
            tags = [t.strip().removeprefix("W/") for t in asked.decode("latin-1").split(",")]
            if mark in tags or "*" in tags:
                return NotModifiedResponse(response.headers)
        return response
