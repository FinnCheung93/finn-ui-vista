"""Register a finished Vista preview. Never edit the application's UI files."""
import argparse
import json
import os
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

SKILL = Path(__file__).resolve().parents[1]
ID = re.compile(r'[a-z0-9][a-z0-9_-]{0,79}')
VERSION = re.compile(r'v\d+\.\d+\.\d+')


def identity():
    front = (SKILL / 'SKILL.md').read_text('utf-8').split('---\n')
    if len(front) < 3 or front[0] or re.findall(r'^name: (.+)$', front[1], re.M) != [SKILL.name]:
        raise ValueError('请核对 Skill 名称与安装目录。')
    pairs = re.findall(r'^  (version|author): "([^"\n]+)"$', front[1], re.M)
    fields = dict(pairs)
    if len(pairs) != 2 or not fields.get('author') or not VERSION.fullmatch(fields.get('version', '')):
        raise ValueError('请核对 SKILL.md 中的版本和署名。')
    return {'name': SKILL.name, **fields}


def credit(tool):
    return '{name} {version} · {author}'.format(**tool)


def plain_file(root, name):
    """Only explicit relative files. Exclude hidden paths, symlinks and NTFS streams."""
    if not name or re.search(r'[\\:#?%<>"|*\x00-\x1f]', name):
        return None
    if any(not p or p.startswith('.') or p.endswith((' ', '.')) for p in name.split('/')):
        return None
    path = root / name
    if path.resolve() == path and path.is_file():
        return path


class Entry(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stamps = []
        self.modules = []
        self.styles = []
        self.preloads = []

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == 'meta' and values.get('name') == 'generator':
            self.stamps.append(values.get('content'))
        elif tag == 'script' and values.get('type') == 'module':
            self.modules.append(values.get('src'))
        elif tag == 'link':
            rel = (values.get('rel') or '').split()
            if 'stylesheet' in rel:
                self.styles.append(values.get('href'))
            if 'modulepreload' in rel:
                self.preloads.append(values.get('href'))


def check_page(folder, tool):
    index = plain_file(folder, 'ui/index.html')
    if not index:
        raise ValueError('缺少 ui/index.html。')
    html = Entry()
    html.feed(index.read_text('utf-8-sig'))
    html.close()
    if html.stamps != [credit(tool)]:
        raise ValueError('页面的 Vista 版本或署名不符。请使用对应模板重新构建，不能只改登记文件。')
    if not html.modules or not html.styles or set(html.modules) & set(html.styles):
        raise ValueError('入口必须引用本地模块脚本和样式表。')
    for src in html.modules + html.preloads + html.styles:
        extensions = {'.css'} if src in html.styles else {'.js', '.mjs'}
        url = urlsplit(src or '')
        rel = url.path.removeprefix('./')
        asset = plain_file(index.parent, rel)
        if (url.scheme or url.netloc or (src or '').startswith('/') or not asset
                or asset.suffix.lower() not in extensions or not asset.stat().st_size):
            raise ValueError(f'请核对 ui/index.html 引用的本地文件 {src!r}。')


def registration(folder):
    path = plain_file(folder, 'vista.json')
    if not path:
        raise ValueError('需要用 prepare.py 登记该交付。')
    raw = path.read_bytes()
    data = json.loads(raw.decode('utf-8-sig'))
    tool = data.get('generator') if isinstance(data, dict) else None
    if (not isinstance(tool, dict) or set(tool) != {'name', 'version', 'author'}
            or tool['name'] != SKILL.name or not isinstance(tool['author'], str)
            or not tool['author'] or not VERSION.fullmatch(str(tool['version']))):
        raise ValueError('已有的 vista.json 不属于此 Skill 或登记信息无效。')
    return raw, data


def prepare(folder, *, check=False):
    folder = Path(os.path.abspath(folder))
    if not ID.fullmatch(folder.name) or folder.resolve() != folder:
        raise ValueError('请使用真实交付目录。ID 使用小写英文字母或数字开头，可含 - 和 _，最多 80 个字符。')
    tool = identity()
    check_page(folder, tool)
    path = folder / 'vista.json'
    if os.path.lexists(path):
        previous, record = registration(folder)
        old = record['generator']
        if old == tool:
            return
        if check:
            raise ValueError('登记与当前 Skill 版号或署名不一致。')
        if tuple(map(int, old['version'][1:].split('.'))) > tuple(map(int, tool['version'][1:].split('.'))):
            raise ValueError('请使用不低于该交付版本的 Skill。')
        record['generator'] = tool
        temp = folder / '.vista.json.next'
        temp_file = temp.open('xb')
        try:
            with temp_file:
                temp_file.write(encode(record))
            if path.resolve() != path or path.read_bytes() != previous:
                raise ValueError('登记已发生变化，请重新核对。')
            temp.replace(path)
        finally:
            temp.unlink(missing_ok=True)
    elif check:
        raise ValueError('尚未登记此交付。')
    else:
        with path.open('xb') as f:
            f.write(encode({'generator': tool}))


def encode(data):
    return (json.dumps(data, ensure_ascii=False, indent=2) + '\n').encode()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='核对 Vista 入口并登记本地交付')
    parser.add_argument('folder', type=Path, help='包含 ui/index.html 的交付目录')
    parser.add_argument('--check', action='store_true', help='只检查本次构建，不写文件')
    args = parser.parse_args()
    try:
        prepare(args.folder, check=args.check)
        print(credit(identity()))
    except (OSError, ValueError, RuntimeError) as error:
        parser.error(str(error))
