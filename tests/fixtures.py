"""Use the documented integration in disposable deliveries, never a private project."""
import re
import shutil
import subprocess
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1] / 'finn-ui-vista'
SCRIPTS = SKILL / 'scripts'
sys.path.insert(0, str(SCRIPTS))
from prepare import prepare

LINK = 'https://prd.airdroid.com/prd-link.html?id=abc12345'


def example():
    guide = (SKILL / 'references/integration.md').read_text('utf-8')
    return re.search(r'```js\n(.*?)\n```', guide, re.S)[1]


def build(root, key='save', code=None):
    folder = root / key
    shutil.copytree(SKILL / 'assets', folder / 'ui')
    (folder / 'ui/workbench.js').write_text(code if code is not None else example(), 'utf-8')
    return folder


def register(root, key='save', code=None):
    folder = build(root, key, code)
    prepare(folder)
    return folder


def command(script, *args):
    return [sys.executable, '-B', '-X', 'utf8', str(SCRIPTS / script), *map(str, args)]


def run_prepare(folder, *args):
    return subprocess.run(command('prepare.py', folder, *args), cwd=folder.parent,
                          text=True, encoding='utf-8', capture_output=True, timeout=10)
