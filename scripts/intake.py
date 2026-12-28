"""Turn a contribution issue into a figure record. Called by .github/workflows/intake.yml.
Reads ISSUE_BODY, ISSUE_NUMBER, ISSUE_USER, ISSUE_KIND (add | edit), ISSUE_APPROVED from the environment, writes the reply to reply.md.
Exit code 0: record written. 2: the form needs fixing. 3: a maintainer has to look at the licence."""
import colorsys, io, json, os, re, sys, urllib.parse, urllib.request
from collections import Counter
from pathlib import Path
R = Path(__file__).resolve().parent.parent; T = json.loads((R/'data/taxonomy.json').read_text(encoding='utf-8'))
IMG = re.compile(r'https://(?:github\.com/user-attachments/assets/[0-9a-f-]{36}|user-images\.githubusercontent\.com/[\w./-]+)')
class Fix(Exception): code = 2
class Look(Exception): code = 3
def fields(body):
    out = {}
    for part in re.split(r'(?m)^### ', body.replace('\r', ''))[1:]:
        k, _, v = part.partition('\n'); v = v.strip(); out[k.strip()] = '' if v == '_No response_' else v
    return out
def http(u, limit=26_000_000, **h):
    with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'scifigure-atlas/1.0', **h}), timeout=60) as r: return r.read(limit)
def codes(v, table):  # "0301 Line Chart, 0302 ..." or names
    names = {n.casefold(): c for c, n in ((c, x if isinstance(x, str) else x[0]) for c, x in table.items())}; out = []
    for x in (y.strip() for y in v.split(',')):
        c = x[:4] if x[:4] in table else x if x in table else names.get(x.casefold())
        if x and not c: raise Fix(f'"{x}" is not a known choice.')
        if c and c not in out: out.append(c)
    return out
def paper(link):
    """Look the paper up; return its details and the licence links the publisher registered."""
    m = re.search(r'arxiv\.org/(?:abs|pdf)/(\d{4}\.\d{4,5})', link) or re.search(r'10\.48550/arxiv\.(\d{4}\.\d{4,5})', link, re.I)
    if m:
        x = http(f'https://export.arxiv.org/oai2?verb=GetRecord&metadataPrefix=arXiv&identifier=oai:arXiv.org:{m[1]}').decode(); g = lambda t: re.sub(r'\s+', ' ', (re.search(rf'<{t}>(.*?)</{t}>', x, re.S) or ['', ''])[1]).strip()
        au = [f'{b} {a}' for a, b in re.findall(r'<keyname>(.*?)</keyname>\s*<forenames>(.*?)</forenames>', x)]
        if not g('title'): raise Fix('That arXiv paper could not be found.')
        return dict(paper=g('title'), authors=', '.join(au[:6]) + (', et al' if len(au) > 6 else ''), venue='arXiv', year=int(g('created')[:4]), url=f'https://arxiv.org/abs/{m[1]}'), [g('license')]
    m = re.search(r'10\.\d{4,9}/[^\s?#"<>]+', urllib.parse.unquote(link))
    if not m: raise Fix('The paper link needs a DOI (https://doi.org/10...) or an arXiv address.')
    try: d = json.loads(http('https://api.crossref.org/works/' + urllib.parse.quote(m[0].rstrip('.,)'))))['message']
    except urllib.error.HTTPError: raise Fix('That DOI could not be found in Crossref.')
    au = [f"{a.get('given', '')} {a.get('family', '')}".strip() for a in d.get('author', [])]
    return dict(paper=re.sub(r'<[^>]+>', '', (d.get('title') or [''])[0]), authors=', '.join(au[:6]) + (', et al' if len(au) > 6 else ''), venue=(d.get('container-title') or [''])[0].replace('&amp;', '&'), year=d['issued']['date-parts'][0][0], url='https://doi.org/' + d['DOI']), [x['URL'] for x in d.get('license', [])]
def licence(urls):
    cc = [u for u in urls if 'creativecommons.org' in u]
    if any(re.search(r'/publicdomain/zero/', u) for u in cc): return 'CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'
    by = [re.search(r'/licenses/by/(\d\.\d)', u) for u in cc]
    if cc and all(by): return f'CC BY {by[0][1]}', f'https://creativecommons.org/licenses/by/{by[0][1]}/'
    if cc: raise Fix(f'The paper is published under {cc[0]}, which this collection cannot accept. Only CC BY and CC0 figures can be shown publicly.')
    if os.environ.get('ISSUE_APPROVED') == 'true': return 'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'  # a maintainer checked the article page
    raise Look('The publisher has not registered a Creative Commons licence for this paper, so it could not be confirmed automatically. A maintainer has to check the licence on the article page and, if it is CC BY, add the label "approved".')
def look(im):  # dominant colours and their hue names
    q = im.convert('RGB').resize((160, 160)).quantize(24); p = q.getpalette(); C = [(n, tuple(p[i*3:i*3+3])) for n, i in sorted(q.getcolors(), reverse=True)]
    def hue(c):
        h, s, v = colorsys.rgb_to_hsv(*(x/255 for x in c)); h *= 360
        return 'grey' if s < .18 or v < .16 else next(n for a, n in ((12, 'red'), (38, 'orange'), (66, 'yellow'), (155, 'green'), (190, 'teal'), (250, 'blue'), (335, 'purple'), (361, 'red')) if h < a)
    v = [(n, c) for n, c in C if hue(c) != 'grey']; k = Counter()
    for n, c in v: k[hue(c)] += n
    return ['#%02X%02X%02X' % c for _, c in v[:8]], [h for h, _ in k.most_common(3)] or ['grey']
def add(f, n, user):
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = 200_000_000; urls = list(dict.fromkeys(IMG.findall(f.get('Figure image', ''))))
    if not urls: raise Fix('No image was attached. Drag the image file into the "Figure image" box and wait for the upload to finish.')
    if 'my own' in f.get('Where is it from?', '').lower():
        need = [k for k in ('Your name as author', 'Figure title') if not f.get(k)]
        if need: raise Fix('For your own work, please also fill in: ' + ', '.join(need) + '.')
        import datetime; d = dict(paper=f['Figure title'], authors=f['Your name as author'], venue='Own work', year=datetime.date.today().year, url=f'https://github.com/{os.environ["GITHUB_REPOSITORY"]}/issues/{n}'); L = ('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/')
    else: d, ls = paper(f.get('Paper link', '')); L = licence(ls)
    if not re.search(r'- \[[xX]\]', f.get('Check before sending', '')) or re.search(r'- \[ \]', f.get('Check before sending', '')): raise Fix('Please tick the boxes under "Check before sending".')
    types, topics = codes(f.get('Chart type', ''), T['types']), codes(f.get('Topic', ''), T['topics']); num = f.get('Figure number', '').strip(); done = []
    if not types: raise Fix('Choose at least one chart type.')
    for j, u in enumerate(urls[:6], 1):
        try: im = Image.open(io.BytesIO(http(u))); im.load()
        except Exception: raise Fix(f'Attachment {j} could not be read as an image. Use PNG, JPG or WebP.')
        im = im.convert('RGBA'); bg = Image.new('RGBA', im.size, 'white'); bg.alpha_composite(im); im = bg.convert('RGB')
        if min(im.size) < 300 or max(im.size) < 700: raise Fix(f'Attachment {j} is only {im.width} × {im.height} pixels. Please upload a sharper version (long side at least 700 pixels).')
        i = f'T{n}' + (f'-{j}' if len(urls) > 1 else ''); im.thumbnail((1800, 2400), Image.LANCZOS); col, hs = look(im); (R/'images/full').mkdir(parents=True, exist_ok=True); (R/'images/thumb').mkdir(parents=True, exist_ok=True)
        im.save(R/f'images/full/{i}.webp', 'WEBP', quality=82); w, h = im.size; im.thumbnail((560, 700), Image.LANCZOS); im.save(R/f'images/thumb/{i}.webp', 'WEBP', quality=78); import datetime
        m = dict(id=i, title=f.get('Figure title') or d['paper'], types=types, topics=topics, **d, fig=('Fig. ' + re.sub(r'(?i)^fig(ure|\.)?\s*', '', num)) if num else 'Figure', licence=L[0], licence_url=L[1], colors=col, hues=hs, best=1, caption=f.get('Original caption', '')[:2400], note=f.get('Why it is worth copying', '')[:600], by=user, added=datetime.date.today().isoformat(), w=w, h=h)
        (R/f'data/items/{i}.json').write_text(json.dumps(m, ensure_ascii=False, indent=1), encoding='utf-8'); done.append(i)
    return done
def edit(f, n, user):
    i = f.get('Figure id', '').strip(); p = R/f'data/items/{i}.json'
    if not re.fullmatch(r'[A-Za-z0-9-]+', i) or not p.exists(): raise Fix('That figure id does not exist. Open the figure on the site and use "Report a problem".')
    m = json.loads(p.read_text(encoding='utf-8'))
    if f.get('What should happen?', '').lower().startswith('remove'):
        p.unlink(); [q.unlink(missing_ok=True) for d in ('full', 'thumb') for q in (R/'images'/d).glob(i + '.*')]; return [i]
    if f.get('Figure title'): m['title'] = f['Figure title'][:200]
    if f.get('Chart type'): m['types'] = codes(f['Chart type'], T['types'])
    if f.get('Topic'): m['topics'] = codes(f['Topic'], T['topics'])
    if f.get('Why it is worth copying'): m['note'] = f['Why it is worth copying'][:600]
    p.write_text(json.dumps(m, ensure_ascii=False, indent=1), encoding='utf-8'); return [i]
def main():
    e = os.environ; f = fields(e['ISSUE_BODY'])
    try: ids = (edit if e['ISSUE_KIND'] == 'edit' else add)(f, int(e['ISSUE_NUMBER']), e['ISSUE_USER']); msg, code = 'Done. The site will show the change in a few minutes: ' + ', '.join(f'`{i}`' for i in ids), 0
    except (Fix, Look) as x: msg, code = str(x) + ('\n\nEdit this issue to correct it, and it will be checked again.' if x.code == 2 else ''), x.code
    Path(R/'reply.md').write_text(msg, encoding='utf-8'); print(msg); return code
if __name__ == '__main__': sys.exit(main())
