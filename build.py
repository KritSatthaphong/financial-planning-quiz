import json, re, random, hashlib, sys, io
from pathlib import Path
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

ROOT = Path(__file__).resolve().parent
MOCKS = 8
TARGET = {1:48,2:40,3:32,4:40,5:48,6:24,7:40,8:64,9:32,10:32,11:40,12:40}

qs, gl, errors = [], [], []
for u in range(1, 13):
    f = ROOT / 'source' / f'unit{u:02d}.txt'
    deck, cur = None, None
    for ln, line in enumerate(f.read_text(encoding='utf-8-sig').splitlines(), 1):
        line = line.rstrip()
        if not line:
            continue
        c, body = line[0], line[1:].strip()
        where = f'{f.name}:{ln}'
        if c == '@':
            deck = body
        elif c == '#':
            page, text = body.split('|', 1)
            cur = {'u': u, 'deck': deck, 'page': int(page), 'q': text.strip(), 'c': [], 'e': '', 'src': where}
            qs.append(cur)
        elif c in '*-':
            if c == '*' and cur['c']:
                errors.append(f'{where} correct choice not first')
            cur['c'].append(body)
        elif c == '=':
            cur['e'] = body
        elif c == '+':
            term, definition, ref = body.split('|')
            d, p = ref.split(':') if ':' in ref else (deck, ref)
            gl.append({'u': u, 't': term.strip(), 'd': definition.strip(), 'img': f'slides/{d}/{int(p)}.webp'})
        else:
            errors.append(f'{where} unknown line: {line[:40]}')

seen = {}
for q in qs:
    if len(q['c']) != 4: errors.append(f"{q['src']} has {len(q['c'])} choices")
    if len(set(q['c'])) != len(q['c']): errors.append(f"{q['src']} duplicate choices")
    if not q['e']: errors.append(f"{q['src']} no explanation")
    if not (ROOT/'slides'/q['deck']/f"{q['page']}.webp").exists(): errors.append(f"{q['src']} missing slide {q['deck']}/{q['page']}")
    if re.search(r'สไลด์|หน้านี้', q['q'] + ''.join(q['c'])): errors.append(f"{q['src']} refers to slides: {q['q']}")
    if q['q'] in seen: errors.append(f"{q['src']} duplicate question of {seen[q['q']]}")
    seen[q['q']] = q['src']
for g in gl:
    if not (ROOT/g['img']).exists(): errors.append(f"glossary {g['t']} missing {g['img']}")

seen_t = {}
for g in gl:
    k = re.sub(r'\s*\(.*?\)', '', g['t']).strip().lower()
    if k in seen_t: print('dup glossary:', g['t'], 'u', g['u'], '<->', seen_t[k]['t'], 'u', seen_t[k]['u'])
    else: seen_t[k] = g
gl = list(seen_t.values())

count = {u: sum(q['u'] == u for q in qs) for u in TARGET}
print('per unit (have/target):', {u: f'{count[u]}/{TARGET[u]}' for u in TARGET})
print('total', len(qs), 'glossary', len(gl))
for u in TARGET:
    if count[u] != TARGET[u]: errors.append(f'unit {u}: {count[u]} questions, target {TARGET[u]}')
if errors:
    print('\n'.join(errors))
    sys.exit(1)

# spread each unit across the mocks, in slide order so every mock covers the whole unit
mocks = [[] for _ in range(MOCKS)]
for u in TARGET:
    unit = sorted((q for q in qs if q['u'] == u), key=lambda q: (q['deck'], q['page']))
    per = TARGET[u] // MOCKS
    for i, q in enumerate(unit):
        mocks[i % MOCKS].append(q)

out = []
for m, mock in enumerate(mocks):
    rng = random.Random(1000 + m)
    slots = [i % 4 for i in range(len(mock))]
    rng.shuffle(slots)
    items = []
    for q, slot in zip(mock, slots):
        r = random.Random(hashlib.md5(q['q'].encode()).hexdigest())
        wrong = q['c'][1:]
        r.shuffle(wrong)
        choices = wrong[:slot] + [q['c'][0]] + wrong[slot:]
        items.append({'id': hashlib.md5(q['q'].encode()).hexdigest()[:8], 'u': q['u'], 'q': q['q'], 'c': choices,
                      'a': slot, 'e': q['e'], 'img': f"slides/{q['deck']}/{q['page']}.webp"})
    out.append(items)

print('mock sizes', [len(m) for m in out])
print('per-unit per mock', [[sum(q['u']==u for q in m) for u in TARGET] for m in out])
print('answer positions', [[sum(q['a']==i for q in m) for i in range(4)] for m in out])
longest = sum(1 for q in qs if len(q['c'][0]) > max(len(x) for x in q['c'][1:]))
print(f'correct choice is strictly the longest in {longest}/{len(qs)}')

data = ROOT / 'data'
data.mkdir(exist_ok=True)
(data/'questions.js').write_text('window.QUIZ=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
(data/'glossary.js').write_text('window.GLOSSARY=' + json.dumps(gl, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
print('written')
