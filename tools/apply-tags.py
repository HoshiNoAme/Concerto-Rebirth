#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
标签规范化 · 应用工具
============================================================
读 tools/标签对照表.txt，重写全站每个页面尾巴上的标签块。

用法：
    python tools/apply-tags.py --dry     # 只打印前后对照，不落盘
    python tools/apply-tags.py           # 真改，并重写 tools/tags-list.md

对照表格式（见 tools/标签对照表.txt 开头的说明）：
    原标签-新标签
    原标签1,原标签2-新标签
    原标签- -                      删除
    原标签-新标签1,新标签2          拆成两个
    --段落名                        决定显示顺序

除了对照表，还会自动补两类标签：
    · SCP 页的收容等级 / 次要等级（safe / euclid / keter / thaumiel / apollyon）
    · EXTRA 表里手写的：新页面第一次定标签时直接加在这里
============================================================
"""
import sys, io, os, re, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAPFILE = os.path.join(ROOT, "tools", "标签对照表.txt")
REPORT = os.path.join(ROOT, "tools", "tags-list.md")

# 只在特定页面上加的标签（写完照旧登记到对照表里）
EXTRA = {
    "vh.html": ["现实扭曲"],
    "ci-engineer.html": ["大排异"],
    "scp9644.html": ["meta", "神性", "宇宙恐怖"],
    # GOC 相关页面统一用「全球超自然联盟」，替代原来的 [goc]
    "amber.html": ["全球超自然联盟"],
    "oacm.html": ["全球超自然联盟"],
    "strike-9021.html": ["全球超自然联盟"],
    "htim9990.html": ["全球超自然联盟", "原创"],
    # 协奏曲协议牵涉到的各方
    "tr-001.html": ["SCP基金会", "混沌分裂者", "蛇之手", "全球超自然联盟", "特异事故处"],
}

LEVELS = {"safe", "euclid", "keter", "thaumiel", "apollyon", "neutralized", "pending"}
# 模板 / 骨架页不自动补等级（它们的等级是占位值）
NO_LEVEL = {"dossier.html", "goc.html", "area12.html", "tech-doc.html", "tech-treaty.html", "mtf-member.html"}

CONTAINERS = [
    re.compile(r'(<div class="doc-tags">)(.*?)(</div>)', re.S),
    re.compile(r'(<div class="docfoot">)(.*?)(</div>)(\s*<div class="credit")', re.S),
    re.compile(r'(<div class="tags">)(.*?)(</div>)', re.S),
]
TAG_SPAN = re.compile(r'<span([^>]*)>\s*\[([^\]<\n]{1,24})\]\s*</span>')


# ---------------------------------------------------------------- 对照表
def load_map():
    pairs, order, section = {}, [], "未分段"
    sec_of = {}
    for raw in io.open(MAPFILE, encoding="utf-8").read().split("\n"):
        line = raw.rstrip()
        if not line.strip() or line.strip().startswith("格式") or line.strip().startswith("or:"):
            continue
        if line.startswith("--"):
            section = line[2:].strip()
            if section not in order:
                order.append(section)
            continue
        # 说明行（不是映射）
        if "-" not in line or not line.strip():
            continue
        left, right = line.split("-", 1)
        lefts = [x.strip() for x in left.split(",") if x.strip()]
        right = right.strip()
        for lft in lefts:
            if not lft:
                continue
            if right in ("-", ""):
                pairs[lft] = []
            else:
                pairs[lft] = [x.strip() for x in right.split(",") if x.strip()]
            sec_of.setdefault(lft, section)

    # 每个标签的排序权重 = (所在段落序号, 段落内出现序号)
    # 新名字也要拿到权重，否则「类寄生虫」「故事线I:织机至上」这些会被甩到最后
    weight = {}
    per = collections.Counter()
    for k, sec in sec_of.items():
        if k not in weight:
            weight[k] = (order.index(sec) if sec in order else len(order), per[sec])
            per[sec] += 1
        for nt in pairs.get(k, []):
            if nt and nt not in weight:
                weight[nt] = (order.index(sec) if sec in order else len(order), per[sec])
                per[sec] += 1
    return pairs, weight


# ---------------------------------------------------------------- 等级
LEVEL_KEYS = ("项目等级", "收容等级", "次要等级", "分级")


def levels_of(live):
    out = []
    patterns = [
        r'<span class="k">(项目等级|收容等级|次要等级)</span>\s*<span class="v[^"]*">(.*?)</span>',
        r'<div class="acs-k">(项目等级|收容等级|次要等级)</div><div class="acs-v">(.*?)</div>',
        r'<div class="k">(项目等级|收容等级|次要等级)</div>\s*<div class="v[^"]*">(.*?)</div>',
    ]
    for pat in patterns:
        for m in re.finditer(pat, live, re.S):
            v = re.sub(r"<[^>]+>", "", m.group(2)).strip().lower()
            if v in LEVELS and v not in out:
                out.append(v)
    return out


# ---------------------------------------------------------------- 改写
def norm(tags, pairs, weight, extra):
    out = []
    for t in tags:
        for nt in pairs.get(t, [t]):
            if nt and nt not in out:
                out.append(nt)
    for t in extra:
        if t not in out:
            out.append(t)
    out.sort(key=lambda x: weight.get(x, (99, 0)))
    return out


def rewrite(block, pairs, weight, extra):
    spans = TAG_SPAN.findall(block)
    if not spans:
        return None, [], []
    old = [t for _, t in spans]
    new = norm(old, pairs, weight, extra)
    if not new or new == old:
        return None, old, new

    attrs0 = spans[0][0]
    m = re.search(r'\bdata-tag="([^"]*)"', attrs0)
    use_data = bool(m)
    tmpl = attrs0.replace(m.group(0), 'data-tag="%s"') if use_data else attrs0

    ind = re.search(r'\n([ \t]*)<span', block)
    ind = ind.group(1) if ind else "      "
    body = "\n" + "\n".join(
        '%s<span%s>[%s]</span>' % (ind, (tmpl % t) if use_data else tmpl, t) for t in new
    ) + "\n" + ind[:-2]
    return body, old, new


# ---------------------------------------------------------------- 主流程
def main(dry):
    pairs, weight = load_map()
    changed, result = 0, {}
    for f in sorted(os.listdir(ROOT)):
        if not f.endswith(".html") or f.startswith("_"):
            continue
        p = os.path.join(ROOT, f)
        s = io.open(p, encoding="utf-8", newline="").read().replace("\r\n", "\n")
        live = re.sub(r"<!--.*?-->", "", s, flags=re.S)
        extra = list(EXTRA.get(f, [])) + ([] if f in NO_LEVEL else levels_of(live))

        done = False
        for pat in CONTAINERS:
            m = pat.search(s)
            if not m:
                continue
            body, old, new = rewrite(m.group(2), pairs, weight, extra)
            if body is None:
                result[f] = old
                done = True
                break
            s = s[:m.start(2)] + body + s[m.end(2):]
            print("%-20s %s" % (f, " ".join(old)))
            print("%-20s %s" % ("", " ".join("[" + t + "]" for t in new)))
            print("")
            result[f] = new
            if not dry:
                io.open(p, "w", encoding="utf-8", newline="").write(s.replace("\n", "\r\n"))
            changed += 1
            done = True
            break
        if not done:
            continue

    # 复核：重新读一遍，确认落盘后的标签
    if not dry:
        result = {}
        for f in sorted(os.listdir(ROOT)):
            if not f.endswith(".html") or f.startswith("_"):
                continue
            live = re.sub(r"<!--.*?-->", "", io.open(os.path.join(ROOT, f), encoding="utf-8").read(), flags=re.S)
            for pat in CONTAINERS:
                m = pat.search(live)
                if m:
                    tags = re.findall(r'\[([^\]<\n]{1,24})\]', m.group(1))
                    if tags:
                        result[f] = tags
                    break

    print("%s：%d 个页面%s" % ("预演" if dry else "已改写", changed, "（未落盘）" if dry else ""))
    if not dry:
        write_report(result)


def write_report(result):
    by = collections.defaultdict(list)
    for f, tags in result.items():
        for t in tags:
            by[t].append(f)
    lines = ["# 站内标签总表", "",
             "共 **%d 个不同标签**，分布在 **%d 个页面**上。" % (len(by), len(result)), "",
             "> 由 `tools/apply-tags.py` 自动生成，改完标签重跑即可更新。", "",
             "| 标签 | 次数 | 出现在 |", "|---|---|---|"]
    for t, ps in sorted(by.items(), key=lambda x: (-len(x[1]), x[0])):
        lines.append("| `[%s]` | %d | %s |" % (t, len(ps), "、".join(p.replace(".html", "") for p in ps)))
    io.open(REPORT, "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print("已重写 tools/tags-list.md")


if __name__ == "__main__":
    main("--dry" in sys.argv)
