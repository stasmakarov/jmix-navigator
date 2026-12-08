#!/usr/bin/env python3
"""Сбор тем с forum.jmix.io / forum.jmix.ru (Discourse public JSON). ~1 req/s, кэш в raw/.
Этапы: lists (списки категорий) -> topics (детали выбранных тем) -> csv (см. build_csv.py)"""
import json, os, sys, time, urllib.request, urllib.error
UA = "jmix-navigator-research/0.1 (personal research; contact: stasmakarov)"
ROOT = os.path.dirname(os.path.abspath(__file__)); RAW = os.path.join(ROOT, "raw")
SITES = {"en": ("https://forum.jmix.io", [("support",5),("community",40),("ai-assistant",53),("general-discussion",8)]),
         "ru": ("https://forum.jmix.ru", [("voprosy-i-problemy",5),("obsuzhdeniya",8)])}
CUTOFF = "2023-12-01"
_last = 0.0
def get(url, path):
    global _last
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return json.load(open(path))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for attempt in range(5):
        wait = 1.0 - (time.time() - _last)
        if wait > 0: time.sleep(wait)
        _last = time.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
            data = urllib.request.urlopen(req, timeout=30).read()
            json.loads(data); open(path, "wb").write(data); return json.loads(data)
        except urllib.error.HTTPError as e:
            if e.code == 429: time.sleep(10 * (attempt + 1)); continue
            if e.code in (403, 404, 410): open(path, "w").write("{}"); return {}
            time.sleep(3)
        except Exception as e:
            time.sleep(3)
    return None

def lists():
    for lang, (base, cats) in SITES.items():
        for slug, cid in cats:
            page = 0
            while True:
                d = get(f"{base}/c/{slug}/{cid}.json?page={page}&order=created", f"{RAW}/{lang}/list/{slug}_{page:04d}.json")
                if not d: break
                ts = d.get("topic_list", {}).get("topics", [])
                if not ts: break
                oldest = min(t["created_at"] for t in ts)
                print(lang, slug, page, len(ts), oldest[:10], flush=True)
                if oldest[:10] < CUTOFF and not any(t.get("pinned") for t in ts) and page > 0: break
                if not d["topic_list"].get("more_topics_url"): break
                page += 1

def all_list_topics():
    out = {}
    for lang in SITES:
        d = f"{RAW}/{lang}/list"
        if not os.path.isdir(d): continue
        for f in sorted(os.listdir(d)):
            j = json.load(open(f"{d}/{f}"))
            for t in j.get("topic_list", {}).get("topics", []):
                if t["created_at"][:10] >= CUTOFF:
                    out[(lang, t["id"])] = t
    return out

def topics(min_views=0):
    ts = all_list_topics(); todo = []
    for (lang, tid), t in ts.items():
        if t.get("posts_count", 1) >= 2 or t.get("views", 0) >= min_views: todo.append((lang, tid, t))
    todo.sort(key=lambda x: -x[2].get("views", 0))
    print("to fetch", len(todo), flush=True)
    for i, (lang, tid, t) in enumerate(todo):
        get(f"{SITES[lang][0]}/t/{tid}.json", f"{RAW}/{lang}/t/{tid}.json")
        if i % 100 == 0: print("topic", i, "/", len(todo), flush=True)

if __name__ == "__main__":
    st = sys.argv[1] if len(sys.argv) > 1 else "all"
    if st in ("lists", "all"): lists()
    if st in ("topics", "all"): topics()
