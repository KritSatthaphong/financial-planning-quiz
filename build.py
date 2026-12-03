import json, re, random, hashlib, sys, io
from pathlib import Path
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

ROOT = Path(__file__).resolve().parent
# category: source folder, number of mocks, shuffle seed, questions per unit
CATS = [
    {'name': 'basic', 'dir': 'source', 'mocks': 8, 'seed': 1000,
     'target': {1:48,2:40,3:32,4:40,5:48,6:24,7:40,8:64,9:32,10:32,11:40,12:40}},
    {'name': 'advanced', 'dir': 'source/adv', 'mocks': 5, 'seed': 2000,
     'target': {1:30,2:25,3:20,4:25,5:30,6:15,7:25,8:40,9:20,10:20,11:25,12:25}},
    # end-of-chapter questions copied from the lessons: one set per unit, original order,
    # the correct choice may be anywhere (marked with *), '#-|' means no slide
    {'name': 'chapter', 'dir': 'source/chapter', 'ordered': True},
]

gl, errors, seen = [], [], {}

def parse(folder, ordered=False):
    qs = []
    for u in range(1, 13):
        f = ROOT / folder / f'unit{u:02d}.txt'
        deck, cur = None, None
        for ln, line in enumerate(f.read_text(encoding='utf-8-sig').splitlines(), 1):
            line = line.rstrip()
            if not line:
                continue
            c, body = line[0], line[1:].strip()
            where = f'{folder}/{f.name}:{ln}'
            if c == '@':
                deck = body
            elif c == '#':
                page, text = body.split('|', 1)
                cur = {'u': u, 'deck': deck, 'page': None if page.strip() == '-' else int(page), 'q': text.strip().replace(chr(92) + 'n', chr(10)), 'c': [], 'e': '', 'src': where, 'a': None}
                qs.append(cur)
            elif c in '*-':
                if c == '*':
                    if cur['a'] is not None: errors.append(f'{where} more than one correct choice')
                    elif cur['c'] and not ordered: errors.append(f'{where} correct choice not first')
                    cur['a'] = len(cur['c'])
                cur['c'].append(body)
            elif c == '=':
                cur['e'] = body
            elif c == '+':
                term, definition, ref = body.split('|')
                d, p = ref.split(':') if ':' in ref else (deck, ref)
                gl.append({'u': u, 't': term.strip(), 'd': definition.strip(), 'img': f'slides/{d}/{int(p)}.webp'})
            else:
                errors.append(f'{where} unknown line: {line[:40]}')
    return qs

out = []
for cat in CATS:
    qs = parse(cat['dir'], cat.get('ordered', False))
    for q in qs:
        if q['a'] is None: errors.append(f"{q['src']} no correct choice")
        if len(q['c']) != 4: errors.append(f"{q['src']} has {len(q['c'])} choices")
        if len(set(q['c'])) != len(q['c']): errors.append(f"{q['src']} duplicate choices")
        if not q['e']: errors.append(f"{q['src']} no explanation")
        if q['page'] is not None and not (ROOT/'slides'/q['deck']/f"{q['page']}.webp").exists(): errors.append(f"{q['src']} missing slide {q['deck']}/{q['page']}")
        if re.search(r'สไลด์|หน้านี้', q['q'] + ''.join(q['c'])): errors.append(f"{q['src']} refers to slides: {q['q']}")
        if q['q'] in seen: errors.append(f"{q['src']} duplicate question of {seen[q['q']]}")
        seen[q['q']] = q['src']

    if cat.get('ordered'):
        built = [[{'id': hashlib.md5(q['q'].encode()).hexdigest()[:8], 'u': q['u'], 'q': q['q'], 'c': q['c'], 'a': q['a'], 'e': q['e'],
                   'img': f"slides/{q['deck']}/{q['page']}.webp" if q['page'] is not None else ''}
                  for q in qs if q['u'] == u] for u in range(1, 13)]
        print(f"== {cat['name']}: total {len(qs)}, per unit {[len(m) for m in built]}")
        if not all(built): errors.append(f"{cat['name']}: every unit needs at least one question")
        out.append(built)
        continue

    target, n = cat['target'], cat['mocks']
    count = {u: sum(q['u'] == u for q in qs) for u in target}
    print(f"== {cat['name']}: total {len(qs)}")
    print('per unit (have/target):', {u: f'{count[u]}/{target[u]}' for u in target})
    for u in target:
        if count[u] != target[u]: errors.append(f"{cat['name']} unit {u}: {count[u]} questions, target {target[u]}")

    # spread each unit across the mocks, in slide order so every mock covers the whole unit
    mocks = [[] for _ in range(n)]
    for u in target:
        unit = sorted((q for q in qs if q['u'] == u), key=lambda q: (q['deck'], q['page']))
        for i, q in enumerate(unit):
            mocks[i % n].append(q)

    built = []
    for m, mock in enumerate(mocks):
        rng = random.Random(cat['seed'] + m)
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
        built.append(items)
    out.append(built)

    print('mock sizes', [len(m) for m in built])
    print('answer positions', [[sum(q['a']==i for q in m) for i in range(4)] for m in built])
    longest = [q for q in qs if len(q['c'][0]) > max(len(x) for x in q['c'][1:])]
    obvious = [q for q in longest if len(q['c'][0]) >= 1.3 * max(len(x) for x in q['c'][1:])]
    print(f'correct choice is strictly the longest in {len(longest)}/{len(qs)}, much longer in {len(obvious)}')
    if '-v' in sys.argv and cat['name'] == 'advanced':
        for q in obvious: print('  ', q['src'], q['c'][0])

ids = [q['id'] for cat in out for m in cat for q in m]
if len(ids) != len(set(ids)): errors.append('duplicate question id')
for g in gl:
    if not (ROOT/g['img']).exists(): errors.append(f"glossary {g['t']} missing {g['img']}")
seen_t = {}
for g in gl:
    k = re.sub(r'\s*\(.*?\)', '', g['t']).strip().lower()
    seen_t.setdefault(k, g)
gl = list(seen_t.values())
print('glossary', len(gl))

if errors:
    print('\n'.join(errors))
    sys.exit(1)

data = ROOT / 'data'
data.mkdir(exist_ok=True)
dump = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
(data/'questions.js').write_text('window.QUIZ=' + dump(out[0]) + ';\nwindow.QUIZ_ADV=' + dump(out[1]) + ';\nwindow.QUIZ_CH=' + dump(out[2]) + ';\n', encoding='utf-8')
(data/'glossary.js').write_text('window.GLOSSARY=' + dump(gl) + ';\n', encoding='utf-8')
print('written')
