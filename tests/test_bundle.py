"""Check dashboard assembly without writing the deployment file or starting a server."""
import unittest
from unittest.mock import patch

from tools.bundle import ENTRY, bundle


class DashboardBundle(unittest.TestCase):
    def test_all_routes_and_rules_are_present_once(self):
        result = bundle()
        self.assertEqual(result.count("Deno.serve(handle);"), 1)
        self.assertTrue(result.endswith("Deno.serve(handle);\n"))
        for name in ("handle", "decode", "changeStory", "serveAccountMail",
                     "runScan", "screen", "gradeRecord", "visionDecision"):
            self.assertEqual(result.count("function " + name + "("), 1, name)
        for line in result.splitlines():
            if line.startswith("import "):
                self.assertIn('from "npm:', line)
        self.assertNotIn('from "./', result)
        self.assertNotIn('from "../', result)

    def test_local_reexports_are_visited_before_use(self):
        files = {
            ENTRY: 'import { score } from "./api.ts";\nconsole.log(score);',
            ENTRY.parent / "api.ts": 'export { score } from "./rules.ts";',
            ENTRY.parent / "rules.ts": "export const score = 1;",
        }
        with patch("pathlib.Path.read_text", autospec=True,
                   side_effect=lambda path, **_: files[path]):
            result = bundle()
        self.assertLess(result.index("const score ="), result.index("console.log"))

    def test_unsupported_imports_and_cycles_fail_before_output(self):
        for source in (
            'import { score as other } from "./rules.ts";',
            'import * as rules from "./rules.ts";',
            'import { handle } from "./index.ts";',
        ):
            with self.subTest(source=source), patch("pathlib.Path.read_text", return_value=source):
                with self.assertRaises(ValueError):
                    bundle()


if __name__ == "__main__":
    unittest.main()
