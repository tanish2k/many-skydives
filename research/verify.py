#!/usr/bin/env python3
"""Check this public extract. No applications, accounts, or network required."""
import json
from pathlib import Path
from itertools import product

data = json.loads((Path(__file__).parent / "data/observations.json").read_text(encoding="utf-8"))

def check(ok, message):
    if not ok:
        raise ValueError(message)

def overlap(a,b):
    return max(0, min(a[1], b[1]) - max(a[0], b[0]))

print("Forms / completed runs only")
matched = total = redirects = 0
for run in data["forms"]["runs"]:
    lanes = run["pages"]
    check(len(lanes) == 2 and {w["side"] for w in lanes} == {"A","B"}, "Expected A and B")
    check({w["profile"] for w in lanes} == {1,2}, "Two separate profiles required")
    check(run["windowGains"] == 0, "Unexpected native window focus gain")
    spans = []
    for w in lanes:
        times = w["editMs"]
        check(times and times == sorted(times), "Page edits out of order")
        check(w["actions"] == len(times) + w["tabs"] and w["tabs"] == 1, "Edit or Tab count")
        check(w["matches"] == 2 and not w["errors"], "Form mismatch or input failure")
        expected = 0 if run["receiver"] == w["side"] else w["actions"]
        check(expected == w["redirected"], "Unexpected routing")
        spans.append((times[0], times[-1]))
        matched += w["matches"]
        total += w["actions"]
        redirects += expected
    span = overlap(*spans)
    check(span == run["overlapMs"], "Different editing intervals")
    print(f"  {run['focus']}: {span/1000:.3f} s including pauses, {sum(w['actions'] for w in lanes)} actions")
check([matched,total,redirects] == [12,108,55], "Typing totals changed")
print(f"  {matched}/12 fields matched, {redirects} of {total} actions redirected")

print("VĀYU / Shift")
keys = data["shift"]["keys"]
check(len(keys)==8 and all(k["receiver"] == "B" and k["released"] for k in keys), "Shift state")
pairs = []
for a,b in product(*[[x for x in keys if x["side"]==side] for side in "AB"]):
    shared = overlap((a["downMs"],a["upMs"]), (b["downMs"],b["upMs"]))
    if shared:
        first = min([a,b],key=lambda k:k["upMs"])["side"]
        pairs.append([shared,first,abs(a["upMs"]-b["upMs"])])
        print(f"  {shared/1000:.3f} s together, {first} released first")
check(pairs == [[4033,"B",125],[1178,"A",367]], "Shift overlap changed")
check(all(abs(k["upMs"]-k["downMs"]-k["durationMs"])<=1 for k in keys), "Shift clock delta")
check([k["peak"] for k in keys[:2]] == [100,100], "First peak values changed")
check(all(n==0 for n in data["shift"]["overlapWindowGains"]), "Window gained focus during Shift overlap")

print("Drag / whole-stroke counters")
rows = data["drag"]["strokes"]
check(len(rows)==6 and len({r["stroke"] for r in rows})==6, "Expected six strokes")
paired = set()
both = 0
for a,b in product(*[[x for x in rows if x["stroke"][0]==s] for s in "AB"]):
    shared = overlap((a["startMs"],a["endMs"]), (b["startMs"],b["endMs"]))
    if not shared:
        continue
    both += shared
    paired.update((a["stroke"],b["stroke"]))
    outside = a["outside"] + b["outside"]
    n = a["tagged"] + b["tagged"]
    seen = a["seen"] + b["seen"]
    off = a["offGuide"] + b["offGuide"]
    print(f"  {a['stroke']} + {b['stroke']}: {shared/1000:.3f} s held together, {outside}/{n} outside, {seen-off}/{seen} delivered moves on guide")
    check(not any(max(a["startMs"],b["startMs"]) <= t <= min(a["endMs"],b["endMs"])
                  for t in data["drag"]["windowGainMs"]), "Window gained focus during drag overlap")
def sums(subset):
    return [sum(r[key] for r in subset) for key in ["outside","tagged","sent","seen","offGuide"]]
joint = sums([r for r in rows if r["stroke"] in paired])
solo = sums([r for r in rows if r["stroke"] not in paired])
check(joint == [255,531,42,42,1] and solo == [0,21,16,16,0], "Drag totals changed")
check(both == 11005, "Hold duration changed")
check(all(r["sent"] == r["seen"] and r["extra"] == 0 for r in rows), "Unmatched movement")
print(f"  Paired {joint[0]}/{joint[1]} outside ({100*joint[0]/joint[1]:.1f}%), solo {solo[0]}/{solo[1]}")
print("Extract is consistent. The two live attempts failed continuous cursor isolation.")
print("This recomputes the published measures. It does not repeat the live experiment.")

control = json.loads((Path(__file__).parent / "data/control.json").read_text(encoding="utf-8"))
trials = control["trials"]
direct = [t for t in trials if t["condition"]=="direct"]
negative = [t for t in trials if t["condition"]=="intentional error"]
check(len(direct)==4 and len(negative)==1, "Unexpected control count")
check({(t["firstDown"],t["firstUp"]) for t in direct} == set(product("AB", repeat=2)), "Incomplete order matrix")
for t in trials:
    check(t["independentRelease"] and t["matchedFields"]==4, "Release or typing check failed")
    check([p["page"] for p in t["pages"]]==["A","B"], "Unexpected targets")
    for p in t["pages"]:
        check(p["moves"]==(24 if p["page"]==t["firstUp"] else 28), "Incorrect control length")
        check(p["wrong"]==int(t["condition"]=="intentional error"), "Known error count differs")
print("Separate headless control: 208/208 regular points matched. Detected both injected errors.")
