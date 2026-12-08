#!/usr/bin/env python3
"""raw/ -> topics.csv. Версия Jmix, исключение 1.x/CUBA/Vaadin8, кластер по ключевым словам."""
import csv, json, os, re, html, collections
import collect
from clusters import CLUSTERS, classify
ROOT = os.path.dirname(os.path.abspath(__file__))
def txt(h): return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h or ""))).strip()
VER = re.compile(r"(?i)\b(?:jmix|jmix[- ]?(?:version|v|platform|studio|bom)?|версии?|версия)\s*[:=]?\s*v?(\d)\.(\d{1,2})(?:\.(\d+))?")
VER2 = re.compile(r"io\.jmix[\w.]*[\"':\s]+(\d)\.(\d{1,2})\.(\d+)|jmix[-_]?bom[^\n]{0,20}?(\d)\.(\d{1,2})\.(\d+)|version\s+['\"](\d)\.(\d{1,2})\.(\d+)['\"]\s*$")
OLD = re.compile(r"(?i)\bcuba\b|vaadin\s*8|jmix\s*1\.\d|jmix\s*v1\b|\b1\.[0-5]\.\d+\s*jmix|на\s+jmix\s*1")
def main():
    ts = collect.all_list_topics(); rows = []
    for (lang, tid), t in ts.items():
        p = f"{ROOT}/raw/{lang}/t/{tid}.json"
        d = json.load(open(p)) if os.path.exists(p) else {}
        posts = d.get("post_stream", {}).get("posts", [])
        op = txt(posts[0]["cooked"]) if posts else txt(t.get("excerpt", ""))
        allp = " ".join(txt(x["cooked"]) for x in posts[:6])
        likes = sum((a.get("count", 0) for x in posts for a in x.get("actions_summary", []) if a.get("id") == 2), 0)
        acc = d.get("accepted_answer") or {}
        tags = [x if isinstance(x, str) else x["name"] for x in t["tags"]]
        head = t["title"] + " " + op
        m = VER.search(head) or VER.search(allp)
        ver = f"{m.group(1)}.{m.group(2)}" + (f".{m.group(3)}" if m.group(3) else "") if m else ""
        major = ver.split(".")[0] if ver else ""
        if "jmix-v2" in tags and not major: major = "2"
        if "jmix-v1" in tags and not major: major = "1"
        reason = ""
        if major == "1" or (OLD.search(t["title"] + " " + op[:1500]) and major != "2" and major != "3"): reason = "jmix1/cuba/vaadin8"
        if "jmix-v1" in tags and major != "2" and major != "3": reason = "jmix1/cuba/vaadin8"
        cl = classify(t["title"], op, tags, allp)
        rows.append(dict(lang=lang, id=tid, url=f"{collect.SITES[lang][0]}/t/{t['slug']}/{tid}", title=t["title"],
            category=("support" if t["category_id"] == 5 else str(t["category_id"])), tags=";".join(tags), views=t["views"],
            replies=t.get("reply_count", 0), posts=t["posts_count"], likes=max(likes, t.get("like_count", 0)), created=t["created_at"][:10],
            solved=int(bool(t.get("has_accepted_answer") or acc)), jmix_version=ver, jmix_major=major, excluded=reason,
            cluster=cl, accepted_excerpt=txt(acc.get("excerpt", ""))[:300], op_excerpt=op[:300], fetched=int(bool(posts))))
    rows.sort(key=lambda r: -r["views"])
    with open(f"{ROOT}/topics.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
    print(len(rows), "rows; excluded", sum(1 for r in rows if r["excluded"]))
    c = collections.Counter(r["cluster"] for r in rows if not r["excluded"]); print(c.most_common())
if __name__ == "__main__": main()
