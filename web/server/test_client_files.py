#!/usr/bin/env python3
"""client_files.py - an update that leaves a file as it was does not make a device download it again.

Run:
    py -3.13 test_client_files.py
"""
from __future__ import annotations

import os
import shutil
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from starlette.applications import Starlette  # noqa: E402
from starlette.routing import Mount  # noqa: E402
from starlette.testclient import TestClient  # noqa: E402

from client_files import ClientFiles  # noqa: E402
from version import code_version  # noqa: E402


class ClientFilesTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix="nimrod_client_files_"))
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.put("a.js", "export const a = 1;")
        self.put("index.html", "<p>page</p>")
        self.put("photo.jpg", "picture")

    def put(self, name, text, at=None):
        p = self.dir / name
        p.write_text(text, encoding="utf-8")
        if at is not None:
            os.utime(p, (at, at))

    def server(self):
        """A new process, as an update starts one: the marks are read again."""
        marks = {}
        code_version(self.dir, marks)
        return TestClient(Starlette(routes=[Mount("/", ClientFiles(directory=str(self.dir), html=True, marks=marks))]))

    @staticmethod
    def asking(r):
        """What a browser sends when it asks about a file it has."""
        return {"If-None-Match": r.headers["etag"], "If-Modified-Since": r.headers["last-modified"]}

    def test_the_same_file_after_an_update_is_not_sent_again(self):
        old = self.server().get("/a.js")
        self.assertEqual(old.status_code, 200)
        self.put("a.js", "export const a = 1;", at=time.time() + 5000)
        r = self.server().get("/a.js", headers=self.asking(old))
        self.assertEqual((r.status_code, r.content), (304, b""))
        self.assertEqual(r.headers["etag"], old.headers["etag"])

    def test_a_changed_file_after_an_update_is_sent_even_with_an_older_date_and_the_same_size(self):
        old = self.server().get("/a.js")
        for at in (time.time() + 5000, time.time() - 5000):
            self.put("a.js", "export const a = 2;", at=at)
            r = self.server().get("/a.js", headers=self.asking(old))
            self.assertEqual((r.status_code, r.text), (200, "export const a = 2;"))

    def test_a_file_edited_while_the_server_runs_is_sent_at_the_next_load(self):
        c = self.server()
        old = c.get("/a.js")
        self.put("a.js", "export const a = 3;", at=time.time() + 5)
        r = c.get("/a.js", headers=self.asking(old))
        self.assertEqual((r.status_code, r.text), (200, "export const a = 3;"))

    def test_a_new_file_and_a_folders_page_and_a_picture_are_served(self):
        c = self.server()
        self.put("new.js", "1")
        self.assertEqual(c.get("/new.js").text, "1")
        page = c.get("/")
        self.assertEqual(page.text, "<p>page</p>")
        self.assertEqual(c.get("/", headers=self.asking(page)).status_code, 304)
        pic = c.get("/photo.jpg")
        self.assertEqual(c.get("/photo.jpg", headers=self.asking(pic)).status_code, 304)

    def test_other_ways_of_asking(self):
        c = self.server()
        etag = c.get("/a.js").headers["etag"]
        self.assertEqual(c.get("/a.js", headers={"If-None-Match": f'"x", W/{etag}'}).status_code, 304)
        self.assertEqual(c.get("/a.js", headers={"If-None-Match": '"x"'}).status_code, 200)
        self.assertEqual(c.head("/a.js").headers["etag"], etag)
        self.assertEqual(c.get("/a.js", headers={"Range": "bytes=0-5"}).status_code, 206)


if __name__ == "__main__":
    unittest.main()
