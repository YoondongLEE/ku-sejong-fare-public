"""Build the single TypeScript file used by the Supabase dashboard, offline."""
import re
from pathlib import Path

BASE = Path(__file__).resolve().parents[1]
ENTRY = BASE / "supabase/functions/fare/index.ts"
OUTPUT = BASE / ".supabase/fare/server-review.ts"

# Only unaliased named imports and re-exports can be safely flattened.
LOCAL = re.compile(
    r'^(?:import|export)\s+\{([\w,\s]+)\}\s+from\s+"(\.{1,2}/[^"]+\.ts)";',
    re.MULTILINE,
)
NPM = re.compile(r'^import [^;]+? from "npm:[^"]+";', re.MULTILINE)


def bundle(entry=ENTRY):
    """Emit dependencies once, before their users. Keep npm imports external."""
    modules = {}
    external = {}
    visiting = set()

    def visit(path):
        """모듈 의존성을 먼저 추가하고 순환 참조와 지원하지 않는 가져오기 문법을 차단한다."""
        if path in modules:
            return
        if path in visiting:
            raise ValueError(f"Circular dependency at {path}")
        visiting.add(path)
        source = path.read_text(encoding="utf-8")
        for names, relative in LOCAL.findall(source):
            if "as" in names.split():
                raise ValueError(f"Aliased import in {path}: {relative}")
            visit((path.parent / relative).resolve())
        source = LOCAL.sub("", source)
        for statement in NPM.findall(source):
            external[statement] = None
        source = NPM.sub("", source)
        if re.search(r"^(?:import\b|export\s+[{}*])", source, re.MULTILINE):
            raise ValueError(f"Unsupported import or re-export in {path}")
        visiting.remove(path)
        modules[path] = source.strip()

    visit(entry.resolve())
    chunks = ["\n".join(external)]
    for path, source in modules.items():
        if source:
            chunks.append(f"// {path.relative_to(BASE)}\n{source}")
    return "\n\n".join(chunks) + "\n"


if __name__ == "__main__":
    result = bundle()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(result, encoding="utf-8")
