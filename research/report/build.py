#!/usr/bin/env python3
"""Build the offline report with Python 3 and pandoc. No network or browser."""
from pathlib import Path
import base64
import json
import re
import subprocess

root = Path(__file__).resolve().parent.parent
page = (root/'report/layout.html').read_text(encoding='utf-8')
def read_md(name):
    text = (root/name).read_text(encoding="utf-8")
    # The first heading and navigation have equivalents in the report layout.
    text = text.split('\n', 4)[4]
    fragment = subprocess.run(['pandoc','-f','gfm','-t','html5','--wrap=none','--shift-heading-level-by=1'],
        input=text,text=True,check=True,capture_output=True).stdout
    fragment = fragment.replace('href="METHODS.md"', 'href="#methods"').replace('href="PRIOR-ART.md"','href="#history"')
    fragment = re.sub(r'<colgroup>.*?</colgroup>', '',fragment,flags=re.S)
    return fragment.replace('<table', '<div class="tablewrap" role="region" aria-label="Study table" tabindex="0"><table').replace('</table>', '</table></div>')
page = page.replace('@@history@@',read_md('PRIOR-ART.md')).replace('@@methods@@',read_md('METHODS.md'))
for key, filename in [('live','data/observations.json'),('control','data/control.json')]:
    raw = json.loads((root/filename).read_text())
    page=page.replace('@@'+key+'@@',json.dumps(raw,separators=(',',':'),ensure_ascii=False).replace('<',r'\u003c'))
for name in ['data/observations.json','data/control.json','verify.py','control.cjs']:
    payload = base64.b64encode((root/name).read_bytes()).decode()
    mime = 'application/json' if name.endswith('.json') else 'text/plain'
    page = page.replace('href="'+name+'"', 'download="'+Path(name).name+'" href="data:'+mime+';base64,'+payload+'"')
if '@@' in page:
    raise SystemExit('Incomplete template')
(root/'index.html').write_text(page,encoding='utf-8')
print('Wrote index.html')

live=json.loads((root/'data/observations.json').read_text(encoding='utf-8'))
rows=[row for row in live['drag']['strokes'] if row['stroke'] in ('A3','B2')]
stats={key:sum(row[key] for row in rows) for key in ('outside','tagged','seen','offGuide')}
stats['within']=stats['seen']-stats['offGuide']
stats['percent']=round(100*stats['outside']/stats['tagged'],2)
stats['on']=round(100*stats['within']/stats['seen'],2)
card=(root/'report/card.html').read_text(encoding='utf-8')
for key, value in stats.items():
    card=card.replace('@@'+key+'@@',str(value))
if '@@' in card:
    raise SystemExit('Incomplete card')
(root/'share.html').write_text(card,encoding='utf-8')
print('Wrote share.html')
