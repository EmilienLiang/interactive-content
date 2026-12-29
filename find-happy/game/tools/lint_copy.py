#!/usr/bin/env python3
"""文案检查：玩家看得到的字里不许出现间隔号和各种横线；旁白只用「你」，只有角色自己说话时才可以说「我」；
已作废的人名在剧情数据和前端源码的任何位置都不许出现（含不显示的字段、注释、配音指令）。
只用标准库。  python3 tools/lint_copy.py [--story script/story.json] [--quiet]
发现错误时退出码为 1；字幕过长只警告，不算错误。"""
import json
import os
import re
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))

# 不许出现在玩家可见文案里的符号：间隔号、项目符号，以及连字符、各种破折号和减号
FORBIDDEN = {
    '\u00b7': '间隔号 ·', '\u2022': '项目符号 •', '\u30fb': '片假名中点 ・', '\u2027': '连字点 ‧',
    '-': '连字符 -', '\u2010': '连字符 ‐', '\u2011': '不断行连字符 ‑', '\u2013': '短破折号 –',
    '\u2014': '破折号 —', '\u2015': '水平线 ―', '\u2212': '减号 −',
}
# 已作废的人名：除 Spring 外，酒店员工只用职务称呼（酒店厨师、调酒师）。tools/build.cjs 里有同一份名单，改动时两边一起改
BANNED_NAMES = ('周师傅', '周小麦', '陈墨', '林远')
# 员工称呼玩家一律「金大牙先生」（v3），旧称呼当作禁用词一起查
BANNED_PHRASES = ('金大牙叔叔', '序章', '第一章', '第二章', '终章', '序 章', '第 一 章', '第 二 章', '终 章', '未结案件', '未 结 案 件', '证词')   # v3e：章节字样和邀请卡抬头不再显示
# 剧情里会显示给玩家的字段；id、素材名、音效名、配音指导（say、tone）不算
DISPLAY = {'text', 'label', 'title', 'sub', 'kick', 'name', 'role', 'desc', 'ask', 'ok', 'wrong', 'small', 'hint',
           'done', 'body', 'yes', 'no', 'noAgain', 'foot', 'via', 'chapter', 'date', 'place', 'tab', 'from', 'tag', 'subs'}
# 这些步骤里的 name 是标签名或音效名，不显示
NAME_IS_ID = {'label', 'sfx', 'amb', 'music'}
CJK = re.compile('[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]')


def ctx(s, i, n=12):
    a, b = max(0, i - n), min(len(s), i + n + 1)
    return ('…' if a else '') + s[a:b].replace('\n', '⏎') + ('…' if b < len(s) else '')


def symbols(s):
    for i, ch in enumerate(s):
        if ch in FORBIDDEN:
            yield i, ch


# 与 game.js 里的 chunks() 一致：先按句末标点切，再把太长的句子按逗号顿号切
SENT = re.compile('[^。！？!?…；;]+[。！？!?…；;]*')
CLAUSE = re.compile('[^，,、：:]+[，,、：:]*')


def chunks(text):
    out, cur = [], ''
    for part in (SENT.findall(text) or [text]):
        if not part:
            continue
        if len(cur + part) <= 30:
            cur += part
        else:
            if cur:
                out.append(cur)
            cur = ''
            if len(part) <= 34:
                cur = part
            else:
                piece = ''
                for seg in (CLAUSE.findall(part) or [part]):
                    if len(piece + seg) > 28 and piece:
                        out.append(piece)
                        piece = seg
                    else:
                        piece += seg
                cur = piece
    if cur:
        out.append(cur)
    return out   # 与 game.js 一致：句末标点保留


def lint_story(path, errors, warns):
    story = json.load(open(path, encoding='utf-8'))
    cast = story.get('cast') or {}
    rel = os.path.relpath(path, ROOT)
    rel = path if rel.startswith('..') else rel

    def check(where, s, spoken):
        for i, ch in symbols(s):
            errors.append('%s %s  %s  「%s」' % (rel, where, FORBIDDEN[ch], ctx(s, i)))
        if '我' in s and not spoken:
            errors.append('%s %s  旁白或界面文案里出现「我」，应改成「你」  「%s」' % (rel, where, ctx(s, s.index('我'))))

    def line_like(o, in_lines):
        return isinstance(o.get('text'), str) and (o.get('t') == 'line' or in_lines)

    def walk(o, where, spoken=False, in_lines=False):
        if isinstance(o, list):
            for i, v in enumerate(o):
                walk(v, '%s[%d]' % (where, i), spoken, in_lines)
            return
        if not isinstance(o, dict):
            return
        if isinstance(o.get('id'), str):
            where += '(' + o['id'] + ')'
        # 角色自己说的话：证词卡 witness 的 lines，以及带 who 的台词
        me_ok = spoken or (o.get('t') == 'line' and o.get('who') in cast)
        if line_like(o, in_lines) and o.get('kind') == 'narr' and not me_ok:
            for ch in ('他', '她'):
                if ch in o['text']:
                    errors.append('%s %s  旁白里出现「%s」（旁白提到 Spring 等人时不用他、她）  「%s」' % (rel, where + '.text', ch, ctx(o['text'], o['text'].index(ch))))
        if line_like(o, in_lines) and o.get('kind') != 'narr':
            parts = o['subs'] if isinstance(o.get('subs'), list) else chunks(o['text'])
            for p in parts:
                if len(p) > 30:
                    warns.append('%s %s  字幕一屏 %d 字（超过 30）「%s」' % (rel, where + '.text', len(p), p))
        for k, v in o.items():
            w = where + '.' + k
            if k in ('voices', 'say', 'tone', 'id'):
                continue
            if k == 'name' and o.get('t') in NAME_IS_ID:
                continue
            if k in DISPLAY:
                for s, sw in strings(v, w):
                    check(sw, s, me_ok and k in ('text', 'subs'))
            elif k == 'lines' and isinstance(v, list):
                walk(v, w, spoken=o.get('t') == 'witness', in_lines=True)
            elif isinstance(v, (dict, list)):
                walk(v, w)

    def strings(v, where):
        if isinstance(v, str):
            yield v, where
        elif isinstance(v, list):
            for i, x in enumerate(v):
                yield from strings(x, '%s[%d]' % (where, i))
        elif isinstance(v, dict):
            for k, x in v.items():
                yield from strings(x, where + '.' + k)

    walk(story, '$')


TAG = re.compile(r'<[^>]*>', re.S)
VISIBLE_ATTR = re.compile(r'''\b(?:aria-label|alt|title|placeholder)\s*=\s*("([^"]*)"|'([^']*)')''')


def lint_template(path, errors):
    rel = os.path.relpath(path, ROOT)
    src = open(path, encoding='utf-8').read()
    body = re.sub(r'<(script|style)\b[^>]*>.*?</\1>', ' ', src, flags=re.S | re.I)
    body = re.sub(r'<!--.*?-->', ' ', body, flags=re.S)
    texts = []
    for m in VISIBLE_ATTR.finditer(body):
        texts.append(('属性 ' + m.group(0).split('=')[0].strip(), m.group(2) if m.group(2) is not None else m.group(3)))
    m = re.search(r'<meta\s+name="description"\s+content="([^"]*)"', src)
    if m:
        texts.append(('meta description', m.group(1)))
    for t in TAG.sub('\n', body).split('\n'):
        t = t.strip()
        if t and not t.startswith('@'):
            texts.append(('正文', t))
    for where, s in texts:
        for i, ch in symbols(s):
            errors.append('%s %s  %s  「%s」' % (rel, where, FORBIDDEN[ch], ctx(s, i)))


def js_strings(src):
    """粗略地把 JS 源码里的字符串字面量挑出来（跳过注释和正则字面量），返回 (行号, 内容)。"""
    out, i, n, line, prev = [], 0, len(src), 1, ''
    while i < n:
        c = src[i]
        if c == '\n':
            line += 1
            i += 1
            continue
        if c.isspace():
            i += 1
            continue
        if src.startswith('//', i):
            j = src.find('\n', i)
            i = n if j < 0 else j
            continue
        if src.startswith('/*', i):
            j = src.find('*/', i + 2)
            j = n if j < 0 else j + 2
            line += src.count('\n', i, j)
            i = j
            continue
        if c in '\'"`':
            j, buf, start = i + 1, [], line
            while j < n and src[j] != c:
                if src[j] == '\\' and j + 1 < n:
                    buf.append(src[j:j + 2])
                    j += 2
                    continue
                if src[j] == '\n':
                    line += 1
                buf.append(src[j])
                j += 1
            out.append((start, ''.join(buf)))
            i, prev = j + 1, 'str'
            continue
        if c == '/' and (prev in ('', 'op') or prev in ('return', 'typeof', 'case')):
            # 正则字面量：一直读到没被转义、也不在 [] 里的 /
            j, cls = i + 1, False
            while j < n and src[j] != '\n':
                if src[j] == '\\':
                    j += 2
                    continue
                if src[j] == '[':
                    cls = True
                elif src[j] == ']':
                    cls = False
                elif src[j] == '/' and not cls:
                    break
                j += 1
            i, prev = j + 1, 'regex'
            continue
        m = re.match(r'[A-Za-z_$][\w$]*', src[i:i + 64])
        if m:
            prev = m.group(0) if m.group(0) in ('return', 'typeof', 'case') else 'id'
            i += len(m.group(0))
            continue
        if c.isdigit():
            prev = 'id'
            i += 1
            continue
        prev = 'id' if c in ')]}' else 'op'
        i += 1
    return out


def lint_js(path, errors):
    rel = os.path.relpath(path, ROOT)
    for line, s in js_strings(open(path, encoding='utf-8').read()):
        # 带中文的字符串一律查；不带中文的只查非 ASCII 的间隔号和破折号（比如拼接用的 ' · '），ASCII 的 - 在代码里另有用处
        if not CJK.search(s) and not any(ch in s for ch in FORBIDDEN if ch != '-'):
            continue
        for i, ch in symbols(s):
            errors.append('%s:%d  字符串  %s  「%s」' % (rel, line, FORBIDDEN[ch], ctx(s, i)))


def lint_css(path, errors):
    rel = os.path.relpath(path, ROOT)
    src = re.sub(r'/\*.*?\*/', '', open(path, encoding='utf-8').read(), flags=re.S)
    for m in re.finditer(r'content\s*:\s*("([^"]*)"|\'([^\']*)\')', src):
        s = m.group(2) if m.group(2) is not None else m.group(3)
        for i, ch in symbols(s):
            errors.append('%s:%d  content  %s  「%s」' % (rel, src.count('\n', 0, m.start()) + 1, FORBIDDEN[ch], ctx(s, i)))


def lint_banned(paths, errors):
    """逐行查原文，不分字段、注释还是字符串：打进成品的文件里一个旧人名都不能有。"""
    for path in paths:
        rel = os.path.relpath(path, ROOT)
        rel = path if rel.startswith('..') else rel
        for n, line in enumerate(open(path, encoding='utf-8'), 1):
            for name in BANNED_NAMES + BANNED_PHRASES:
                i = line.find(name)
                if i >= 0:
                    why = '已作废的人名「%s」，员工只用职务称呼' % name if name in BANNED_NAMES else '旧称呼「%s」，员工称呼玩家一律「金大牙先生」' % name
                    errors.append('%s:%d  %s  「%s」' % (rel, n, why, ctx(line.rstrip('\n'), i)))


def main(argv):
    story = 'script/story.json'
    if '--story' in argv:
        story = argv[argv.index('--story') + 1]
    story = story if os.path.isabs(story) else os.path.join(ROOT, story)
    errors, warns = [], []
    lint_story(story, errors, warns)
    lint_template(os.path.join(ROOT, 'src/page.template.html'), errors)
    lint_js(os.path.join(ROOT, 'src/game.js'), errors)
    lint_css(os.path.join(ROOT, 'src/style.css'), errors)
    src_dir = os.path.join(ROOT, 'src')
    lint_banned([story] + [os.path.join(src_dir, f) for f in sorted(os.listdir(src_dir)) if f.endswith(('.js', '.css', '.html'))], errors)
    if '--quiet' not in argv:
        for w in warns:
            print('警告  ' + w)
    for e in errors:
        print('错误  ' + e)
    print('文案检查：%d 个错误，%d 个警告' % (len(errors), len(warns)))
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
