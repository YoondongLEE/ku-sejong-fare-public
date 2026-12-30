"""배포 명령을 실행하지 않고 판독기의 패키지 구성과 독립 실행을 확인한다."""

import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

WORKER = Path(__file__).resolve().parents[1] / "services" / "worker"


class WorkerPackage(unittest.TestCase):
    def test_package_contains_runtime_sources(self):
        """새 모듈이 초기 설치와 업데이트 중 한 쪽에서 누락되는 것을 막는다."""
        expected = {"service.py", "Dockerfile"}
        expected.update(
            p.relative_to(WORKER).as_posix()
            for p in (WORKER / "recognition").glob("*.py")
        )
        for args in [[], ["--update"]]:
            with self.subTest(args=args):
                # prepare.sh는 명령문을 출력하기만 한다. 출력에서는 파일 블록만 읽는다.
                text = subprocess.check_output(
                    ["bash", str(WORKER / "prepare.sh"), *args], text=True
                )
                files = re.findall(
                    r"cat > ([a-zA-Z_./]+) <<'END_FILE'\n(.*?\n)END_FILE\n",
                    text,
                    re.DOTALL,
                )
                self.assertCountEqual([name for name, _ in files], expected)
                for name, body in files:
                    self.assertEqual(body, (WORKER / name).read_text(encoding="utf-8"))

    def test_isolated_entry(self):
        """네트워크를 열지 않고 컨테이너와 같은 디렉터리 구조에서 진입점을 불러온다."""
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "recognition").mkdir()
            for path in [WORKER / "service.py", *(WORKER / "recognition").glob("*.py")]:
                (root / path.relative_to(WORKER)).write_bytes(path.read_bytes())
            # -I에서는 작업 폴더가 자동으로 모듈 검색 경로에 들어가지 않는다.
            program = """
import sys
from unittest.mock import patch
sys.path.insert(0, sys.argv[1])
import service
with patch.object(service, "HTTPServer") as server:
    service.main()
    server.return_value.serve_forever.assert_called_once()
"""
            subprocess.run(
                [sys.executable, "-I", "-c", program, folder], check=True, cwd=root
            )
