"""Build the single-file Dashboard variant; no .env files needed."""
from pathlib import Path
base = Path(__file__).resolve().parents[1]
src = base / 'supabase/functions/fare'
handler = (src / 'handler.ts').read_text()
for relative in ('./certificate.ts','./retention.ts','./ocr.ts','../../../src/screen.ts'):
    line = next(line for line in handler.splitlines() if f'from "{relative}"' in line)
    handler = handler.replace(line, (src / relative).read_text())
out = base / '.supabase/fare/server-review.ts'
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(handler+'\nDeno.serve(handle);\n')
