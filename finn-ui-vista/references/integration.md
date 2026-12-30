# 将一份 UI 接入 Vista

## 最小可运行示例

在交付根目录下新建 `save/ui/`，把本包 [assets](../assets/) 中四个文件原样复制进去。在 `save/ui/` 中与 `index.html` 同级新建 `workbench.js`，内容如下。

```js
import { startVista } from './vista.js'

startVista({
  title: '保存设置',
  sizes: { Phone: [390, 844] },
  views: [
    { id: 'ready', title: '待保存', group: '设置' },
    { id: 'saved', title: '保存完成', group: '设置' }
  ],
  mount(host, id, { readOnly }) {
    const button = document.createElement('button')
    host.append(button)
    let saved = id === 'saved'
    function render() {
      button.textContent = saved ? '已保存' : '保存'
      button.disabled = saved
    }
    if (!readOnly) button.onclick = () => {
      saved = true
      render()
    }
    return { render, unmount() { button.remove() } }
  }
})
```

按 [Skill](../SKILL.md) 登记并启动。打开 `/save/ui/?view=tiles#ready`，点「保存」，再点画面上方的「待保存」进入单页。按钮应保持「已保存」。回到平铺按 R 恢复起点。

## 接入实际项目

- ID 取小写英文或数字开头的稳定目录名，可含 `-`、`_`，最长 80 个字符。服务只访问交付根的直接子目录。一个 ID 对应一份需求，避免每次修改换地址。
- 业务项目已有编译步骤时，把模板和 `workbench.js` 接到项目源码入口，沿用项目构建。最终 `ui/index.html` 需保留模板的生成工具标记，使用相对路径加载本地模块脚本、样式和依赖。不要把整个源仓放进 `ui/`。本地服务仅供可信 UI，各交付共享本机来源。
- `prepare.py` 只写 `ui/` 旁的 `vista.json`，自动登记工具、版本和署名。检查覆盖目录名、首页标记、直接引用的模块、预加载和样式。动态依赖及按钮是否可操作要在浏览器实测。
- `startVista` 的参数按下表准备。只在项目入口维护场景和 PRD。场景来源已有清单时，从它映射生成 `views`。

| 参数 | 约定 |
|---|---|
| `title`、`views` | 需求名和有序场景。每项含唯一、非空的字符串 `id` 和 `title`。可用 `group` 分组。变体用 `singleOnly: true` 和对应主画面的 `gridId`，选中时替换该平铺位置。至少有一个主画面。 |
| `sizes` | 尺寸名到 `[宽, 高]` 的映射，宽高均为正数。`device` 指定默认尺寸名。可选 `languages` 为语言码到显示名的映射，`language` 指定默认码。默认取第一项。 |
| `mount(host, id, { readOnly })` | 在独立的 `host` 内创建 UI，返回 `render(id, language)` 和 `unmount()`。使用相对查询和实例内状态，避免全局 ID、越界样式和共享可变状态。卸载时释放监听、计时器和实例。 |
| `readOnly` | `false` 表示当前画面可操作。`true` 表示附近的只读画面，复用同一产品代码，不能抢焦点、启动流程或发起业务写入。产品主脚本只加载一次。 |
| `flow`、`prd` | 没有交互流程时填 `flow: false`。有 PRD 时填原始固定链接 `https://prd.airdroid.com/prd-link.html?id=<固定ID>`。首次评审自动加 `&reader`，无需复制正文或传入阅读参数。 |
| `pageTitle`、`storagePrefix` | 可选的浏览器标题与项目存储前缀。 |

地址形如 `/<id>/ui/?view=single&size=Phone&lang=en#ready`。使用实际声明的尺寸、语言和场景。视图为 `flow`、`tiles`、`single`、`review`。多个主画面才有平铺，关联有效 PRD 才有评审。

同一画面切换视图时保留操作。刷新按地址恢复视图、尺寸、语言和场景。画面里刚填的内容和点过的按钮由业务 UI 自行保存。
