"""Turns a Claude Code session JSONL into readable Markdown, redacting secrets and marking each redaction."""
import json, re, sys
src, dst = sys.argv[1], sys.argv[2]
REDACT = [
    (re.compile(r'gh[pousr]_[A-Za-z0-9]{20,}'), '[REDACTED: GitHub personal access token]'),
    (re.compile(r'github_pat_[A-Za-z0-9_]{20,}'), '[REDACTED: GitHub personal access token]'),
    (re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----'), '[REDACTED: private key]'),
    (re.compile(r'[A-Za-z0-9._%+-]+@gmail\.com'), '[REDACTED: email address]'),
    (re.compile(r'(?i)(POSTGRES_PASSWORD|SPRING_DATASOURCE_PASSWORD|DB_PASSWORD)=(?!\$|chess_arena|change)[^\s"\']+'), r'\1=[REDACTED: database password]'),
]
counts = {}
def red(t):
    for rx, rep in REDACT:
        t, n = rx.subn(rep, t)
        if n: counts[rep] = counts.get(rep, 0) + n
    return t
def clip(t, n):
    return t if len(t) <= n else t[:n] + f'\n… [{len(t) - n} more characters of tool output not shown]'
out = ['# Chess Arena: Claude Code session transcript\n',
       'Exported from the local session file. Text is unedited except for marked redactions. Long tool outputs are '
       'shortened (marked) and images are replaced by a note.\n']
for line in open(src, encoding='utf-8'):
    try: e = json.loads(line)
    except Exception: continue
    t = e.get('type'); ts = e.get('timestamp', '')
    if t == 'summary' or e.get('isCompactSummary'):
        msg = e.get('message', {}); c = msg.get('content') if isinstance(msg, dict) else None
        if isinstance(c, str): out.append(f'\n---\n**[Context summary inserted by Claude Code, {ts}]**\n\n{red(c)}\n')
        continue
    if t not in ('user', 'assistant'): continue
    msg = e.get('message', {}); content = msg.get('content')
    if isinstance(content, str): content = [{'type': 'text', 'text': content}]
    for b in content or []:
        k = b.get('type')
        if k == 'text' and b.get('text', '').strip():
            who = 'User / harness' if t == 'user' else 'Claude'
            out.append(f'\n### {who} · {ts}\n\n{red(b["text"])}\n')
        elif k == 'thinking':
            continue
        elif k == 'tool_use':
            inp = json.dumps(b.get('input', {}), ensure_ascii=False, indent=1)
            out.append(f'\n**Tool call: `{b.get("name")}`** · {ts}\n```\n{red(clip(inp, 6000))}\n```\n')
        elif k == 'tool_result':
            c = b.get('content'); parts = []
            if isinstance(c, str): parts.append(c)
            elif isinstance(c, list):
                for x in c:
                    if x.get('type') == 'text': parts.append(x.get('text', ''))
                    elif x.get('type') == 'image': parts.append('[image omitted]')
            out.append(f'\n<details><summary>Tool result</summary>\n\n```\n{red(clip(chr(10).join(parts), 3000))}\n```\n</details>\n')
        elif k == 'image':
            out.append('\n[image omitted]\n')
open(dst, 'w', encoding='utf-8').write(''.join(out))
print('redactions:', counts)
