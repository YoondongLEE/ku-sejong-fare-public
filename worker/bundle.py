"""Build the single-file Dashboard variant; no .env files needed."""
import re
from pathlib import Path
base = Path(__file__).resolve().parents[1]
src = base / 'supabase/functions/fare'
handler = (src / 'handler.ts').read_text()
for relative in ('./certificate.ts','./retention.ts','./ocr.ts','../../../src/screen.ts'):
    pattern = r'^import\s+\{[^}]+\}\s+from "' + re.escape(relative) + r'";'
    handler, count = re.subn(pattern, lambda _: (src / relative).read_text(), handler, flags=re.M)
    if count != 1:
        raise RuntimeError(f"Expected one import of {relative}")
out = base / '.supabase/fare/server-review.ts'
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(handler+'\nDeno.serve(handle);\n')
