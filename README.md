# Finn UI Vista

把一份可交互的 UI 接到固定的桌面预览站。Builder 在 Codex 浏览器里批注业务控件，改完复看原地址。需要分享时，带同一套工作台的静态文件走项目原有的发布流程。

**维护整个仓库，安装内层 [finn-ui-vista/](finn-ui-vista/)，分享指定交付的 `ui/`。** 一份需求对应一个稳定 ID 和一个地址。版本及署名见 [SKILL.md](finn-ui-vista/SKILL.md)。

## 日常使用

在 Codex 中使用 `$finn-ui-vista`，给出 UI 源码、交付目录和需求 ID。有 PRD 时补充固定链接。第一次可照[保存设置示例](finn-ui-vista/references/integration.md#最小可运行示例)操作。独立安装只需保留同名内层目录及其内容。

手动操作时，在**工程根目录**运行下面的命令。示例用 `.local/save/ui/index.html`，实际使用时替换根目录与 ID。运行工具只用 Python 标准库，工作台在浏览器中运行。

```powershell
python -B -X utf8 finn-ui-vista/scripts/prepare.py .local/save
python -B -X utf8 finn-ui-vista/scripts/prepare.py .local/save --check
python -B -X utf8 finn-ui-vista/scripts/vista.py .local --open save --port 4184
```

- 前两条分别登记构建、只读核对。`vista.json` 放在 `ui/` 旁边，只记生成工具、版本和署名。画面、尺寸、语言和 PRD 由 UI 源码的 `workbench.js` 声明。
- 仅在需要预览时启动服务。同一交付根已有 Vista 服务就跳过第三条，直接打开 `http://127.0.0.1:4184/save/ui/`。添加另一份交付或重新构建后，在原端口打开对应地址即可。`--open` 指定根地址默认转到哪一份。看稿结束后，在启动它的终端按 `Ctrl+C` 关闭。下次启动仍可使用原链接。
- 首次接入核对真实点击、刷新和重置。改外壳先改内层模板，再重新构建目标。升级 Skill 不会重写已有交付。分享前按 [Skill 操作说明](finn-ui-vista/SKILL.md#分享)核对发布范围。

## 项目地图

| 要做的事 | 从这里开始 |
|---|---|
| 安装、接入或批注一份 UI | [Skill](finn-ui-vista/SKILL.md) · [接口与可运行示例](finn-ui-vista/references/integration.md) |
| 查交付登记和本机服务 | [登记与检查](finn-ui-vista/scripts/prepare.py) · [只读服务](finn-ui-vista/scripts/vista.py) |
| 修改工作台 | [产品边界](docs/product.md) · [设计系统](design-system/README.md) · [四份模板文件](finn-ui-vista/assets/) |
| 复验接入与交互 | [示例构造](tests/fixtures.py) · [交付检查](tests/test_delivery.py) · [浏览器回归](tests/test_browser.py) |

本机交付放 `.local/`，私有验收记录放 `docs/preview-checks.md`。两者不入 Git。新检出无需这些文件即可运行测试。

## 验证入口

以下命令使用 Python 3.12 验证过。只做登记与服务检查时可直接执行第一行。完整回归另需 Playwright 和 Chromium，实测 Playwright 1.60.0。未安装时，在开发环境执行 `python -m pip install playwright==1.60.0` 及 `python -m playwright install chromium`。

```powershell
python -B -X utf8 -m unittest discover -s tests -p test_delivery.py -v
python -B -X utf8 -m unittest discover -s tests -v
```

完整回归直接使用 Skill 示例和真实启动命令，按需打开临时回环端口，离线模拟 PRD。核对失败与跳过项。原生批注、真实 PRD 权限与线上部署分别实测。

## 版本与恢复

只在外层执行 Git 操作。改版本时同步 `SKILL.md` 的元数据与 [入口模板](finn-ui-vista/assets/index.html) 的 `generator`，运行完整回归。从工程根运行 `git archive --format=zip --output=../finn-ui-vista-v0.3.0.zip v0.3.0 finn-ui-vista` 可导出这一版的纯 Skill。

恢复前在空目录用 `git clone --branch v0.3.0 . ../vista-check-030` 核对完整工程。

© Finn
