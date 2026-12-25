import os, re, json, time, tempfile, subprocess
from concurrent.futures import ProcessPoolExecutor
import fitz

FA2EN = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')
PILL_RE = re.compile(
    r'(?:^|\n)\s*(\d{1,4})\s*[.\-،:؛»«]*\s*(?:گزین|گوین|گزب|گز|پاسخ|جواب)[^\n]{0,24}?([1-4])(?![0-9])'
)
TOPIC_RE = re.compile(r'مبحث\s*(\d{1,3})')

def ocr_col(img_path, clip_frac, thresh=148):
    doc = fitz.open(img_path)
    page = doc[0]
    r = page.rect
    clip = fitz.Rect(r.width * clip_frac[0], r.height * clip_frac[1], r.width * clip_frac[2], r.height * clip_frac[3])
    pix = page.get_pixmap(clip=clip, dpi=220, colorspace=fitz.csGRAY)
    samples = bytearray(pix.samples)
    for i in range(len(samples)):
        samples[i] = 0 if samples[i] < thresh else 255
    bpix = fitz.Pixmap(fitz.csGRAY, pix.width, pix.height, bytes(samples), False)
    with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as tf:
        tmp = tf.name
    try:
        bpix.save(tmp)
        out = subprocess.check_output(
            ['tesseract', tmp, 'stdout', '-l', 'fas', '--psm', '6'],
            stderr=subprocess.DEVNULL,
            timeout=25,
        ).decode('utf-8', 'ignore')
        return out
    except Exception:
        return ''
    finally:
        try: os.unlink(tmp)
        except Exception: pass

def process_page(args):
    book_dir, page_num = args
    img_path = os.path.join(book_dir, f'page_{page_num}.jpg')
    if not os.path.exists(img_path):
        return (page_num, '', '')
    right_txt = ocr_col(img_path, (0.50, 0.07, 0.96, 0.95))
    left_txt = ocr_col(img_path, (0.04, 0.07, 0.50, 0.95))
    return (page_num, right_txt, left_txt)

def repair_qnum(raw_q, last_q):
    if last_q <= 0:
        return raw_q if 1 <= raw_q <= 3000 else None
    if last_q < raw_q <= last_q + 25:
        return raw_q
    # Repair dropped leading digit(s): e.g. last_q=16, raw_q=7 -> 17; last_q=19, raw_q=0 -> 20
    s_raw = str(raw_q)
    for cand in range(last_q + 1, last_q + 12):
        if str(cand).endswith(s_raw):
            return cand
    # Maybe new chapter/section reset to 1..5
    if 1 <= raw_q <= 5:
        return raw_q
    return None

def parse_book(book_id, start_pg, end_pg, topics_file, answers_file):
    t0 = time.time()
    book_dir = f'/var/www/kanonashtiani/data/books/{book_id}'
    topics = json.load(open(topics_file, encoding='utf-8'))
    topic_ids = {int(t['id']) for t in topics}
    existing = json.load(open(answers_file, encoding='utf-8')) if os.path.exists(answers_file) else {}

    pages = list(range(start_pg, end_pg + 1))
    workers = min(4, os.cpu_count() or 2)
    with ProcessPoolExecutor(max_workers=workers) as ex:
        results = list(ex.map(process_page, [(book_dir, p) for p in pages]))

    cur_topic = 1
    last_q = 0
    extracted = {}

    for page_num, right_txt, left_txt in results:
        for col_txt in (right_txt, left_txt):
            clean = col_txt.translate(FA2EN).replace('\u200e', ' ').replace('\u200f', ' ')
            # Walk through topic headers and question pills in reading order
            events = []
            for m in TOPIC_RE.finditer(clean):
                tid = int(m.group(1))
                if tid in topic_ids:
                    events.append((m.start(), 'topic', tid, None, None))
            matches = list(PILL_RE.finditer(clean))
            for idx, m in enumerate(matches):
                end_pos = matches[idx + 1].start() if idx + 1 < len(matches) else len(clean)
                exp = re.sub(r'\s+', ' ', clean[m.end():end_pos]).strip()
                events.append((m.start(), 'q', int(m.group(1)), int(m.group(2)) - 1, exp[:600]))
            events.sort(key=lambda x: x[0])

            for _, kind, a, b, exp in events:
                if kind == 'topic':
                    cur_topic = a
                else:
                    qnum = repair_qnum(a, last_q)
                    if qnum is None:
                        continue
                    last_q = qnum
                    key = str(cur_topic)
                    extracted.setdefault(key, {})[qnum] = {
                        'qNum': qnum,
                        'answer': b,
                        'ansPdfPage': page_num,
                        'explanation': exp,
                    }

    # Merge: prefer newly extracted clean 2-column entries, keep existing valid ones not found
    merged = {}
    new_count = 0
    total_valid = 0
    for t in topics:
        tk = str(t['id'])
        by_q = {}
        # Start with existing valid entries (if reasonable)
        for e in (existing.get(tk) or []):
            if e and e.get('answer') in (0, 1, 2, 3) and isinstance(e.get('qNum'), int) and 1 <= e['qNum'] <= 3000:
                if (e.get('ansPdfPage') or 0) < 685:
                    by_q[e['qNum']] = e
        # Overlay clean 2-column extracted entries
        for qn, e in (extracted.get(tk) or {}).items():
            if qn not in by_q:
                new_count += 1
            by_q[qn] = e
        arr = [by_q[k] for k in sorted(by_q.keys())]
        merged[tk] = arr
        total_valid += len(arr)

    ts = time.strftime('%Y%m%d-%H%M%S', time.gmtime())
    os.makedirs('/var/www/kanonashtiani/data/backups', exist_ok=True)
    with open(f'/var/www/kanonashtiani/data/backups/{book_id}_answers_pre2col-{ts}.json', 'w', encoding='utf-8') as bf:
        json.dump(existing, bf, ensure_ascii=False)
    with open(answers_file, 'w', encoding='utf-8') as of:
        json.dump(merged, of, ensure_ascii=False)

    print(f'{book_id}: DONE in {time.time()-t0:.1f}s | total_valid={total_valid} | newly_added={new_count}')

if __name__ == '__main__':
    parse_book('hoosh_6', 565, 684, '/var/www/kanonashtiani/server/data/hoosh_topics.json', '/var/www/kanonashtiani/server/data/hoosh_6_answers.json')
    parse_book('hoosh_8_9', 559, 684, '/var/www/kanonashtiani/server/data/hoosh_topics_8_9.json', '/var/www/kanonashtiani/server/data/hoosh_8_9_answers.json')
