# Zest 出过的错误

1. 每个错误在这里有一条：看到什么、原因、怎样发现、哪个测试守住它。
2. 错误按种类放。能写成测试的，每一类有一个测试把同类的东西全部查一遍（都查）；机器判断不了的，写一行发布前要用眼睛看什么。
3. 提交时自动核对（`npm run failures`）：没有测试，或者写着的测试改了名、删掉了，检查就不通过，并说明怎么补。
4. 发布前运行 `npm run eyes`，它按这一版改过的地方列出要看的几项，看完才能发布。
5. 修新的错误：先让测试在旧代码上失败，再修，再添一条；如果这一类原有的检查发现不了它，把检查也补上。
6. 这里是公开的，不写真实文库的内容、密钥、人名和电脑上的路径。推测的原因要写明是推测。

## 文献列表的列

- 都查：`tests/every-column.test.cjs › every column puts papers without a value last, both ways, and keeps its direction`、`tests/every-column.test.cjs › every setting that a column reads changes the list, and its order with it`、`tests/every-column.test.cjs › what is known later puts a list in its order again`、`tests/every-column.test.cjs › every column leaves a note and a file empty`
- 发布前看：每一列点两次列名，升序和降序都看；再选中一行，在列表有焦点和没有焦点时各看一次：没有糊成一团或陷进底色的图形。窗口收到 1000 像素宽，标题仍读得出。
- 相关：`src/columns`、`src/views`、`src/ui/marks.ts`、`src/ui/listStyles.ts`

### 按 Zest 的列排序，点不出降序；降序时没有数据的排在最前

- 原因：Zotero 只记住列偏好里已有的列的方向，降序时连空值一起倒，启动时又先排序后注册列。现在补上记录，空值总在最后，注册和数据变化后重排，重启后次序不变。
- 发现：2.0.1，Zotero 10 和 11。只点一次升序发现不了。
- 测试：`tests/every-column.test.cjs › every column puts papers without a value last, both ways, and keeps its direction`、`tests/sorting.test.cjs › only lists ordered by what has changed are sorted again, hidden ones once they are seen`、`tests/library-views.test.cjs › a library view that loads late gets everything the first one got, its order too`、`scripts/phase-e-probe.js › sort.papersWithoutValueComeLast`、`tests/every-column.test.cjs › what is known later puts a list in its order again`

### 只有影响因子的期刊排到一区前面

- 原因：排序键里缺一项时，后面的补到了前面的位置。每个字段各占一位。
- 发现：2.0.1。文库里要有只有影响因子、没有分区的期刊。
- 测试：`tests/sorting.test.cjs › ranks are compared field by field, also where a journal lacks one`

### 选中行里的状态文字、星星和作者记号几乎看不见

- 原因：选中时 Zotero 只换这一行的背景和文字颜色，`--fill-*` 不变。选中行里的文字、细条和星星改用这一行的文字颜色。
- 发现：1.7.4 之后，浅色主题。只看未选中的行发现不了。
- 测试：`tests/list-cells.test.cjs › on the selected row nothing keeps a gray, a gold or an accent of its own`、`scripts/phase-f-probe.js › status.column.selectedRowIsReadable`

### 选中行没有状态时，“状态”列显示一团白色

- 原因：圆点的白底和白边比单元格高，上下被裁掉。选中行的圆点改用那一行的文字颜色，不再加底色。
- 发现：2.0.1，用户截图。要选中一篇没有状态的文献。
- 测试：`tests/list-cells.test.cjs › a status dot on the selected row is drawn in the colour of its text, on no ground of its own`

### 选中行里，“彩色标签”和“标注”列的颜色陷进蓝底，几乎看不见

- 原因：颜色有含义，不能像状态那样换成文字颜色。选中时给圆点和色条加一圈文字颜色的细边；单元格只有圆点高时细边会被裁掉，所以有最小高度。
- 发现：2.1.0，Zotero 10 和 11。列表有焦点时才是蓝底，失去焦点是灰底，要分开看。
- 测试：`tests/list-cells.test.cjs › on the selected row the colours of tags and annotations stay, with a line around them`

### 笔记和附件的行里也有状态圆圈和空星，点了写不进去

- 原因：画的时候没有看条目类型。只有论文有状态和评级；不能改的论文只显示已经给的星。
- 发现：1.7.4 之后的开发分支。列表里展开一篇论文的笔记和附件。
- 测试：`tests/every-column.test.cjs › every column leaves a note and a file empty`、`tests/list-cells.test.cjs › only a paper is offered a status and stars; a note or a file has neither`

### “标注”列的细条不到一像素宽，看不清

- 原因：固定分成 40 段，与列宽无关。改为与阅读热度同一种画法，最多 10 格。
- 发现：1.7.4 之后的开发分支。
- 测试：`tests/list-cells.test.cjs › annotations are drawn over the pages of the paper, the way reading is`、`tests/annotations.test.cjs › page count changes rescale the histogram; time-only ticks do no work`

### 页热度画成标题下的细线，像误画的下划线

- 原因：标题列太挤，画什么都像错误，还与“阅读”列重复。标题上不再画页热度；改画在标题右边也不行，会挤短标题。
- 发现：2.0.1 及更早，用户指出。
- 测试：`tests/rating-display.test.cjs › a paper that was read keeps its whole title, with no mark of page heat`

### 全新安装后，标题列只有 30 到 83 像素宽

- 原因：Zotero 先扣掉没有 `flex` 的列的固定宽度，窗口较窄时留给标题的成了负数，这个宽度还会被存下来。Zest 的列同时登记宽度和 `flex`；负的宽度不再保存，旧的启动时清掉。
- 发现：2.1.0 及更早，Zotero 10 和 11。要用全新配置和 1000 像素宽的窗口启动，宽窗口启动看不出来。
- 测试：`tests/view-groups.test.cjs › in a new profile the title keeps its share beside the columns of Zest`、`tests/view-groups.test.cjs › a width below zero is neither kept nor stays in the preferences`、`scripts/phase-e-probe.js › columns.titleKeepsItsShareInANewProfile`

### 套用列布局后标题列缩到约 30 像素，再恢复也回不到原样

- 原因：布局没有按列表宽度计算，恢复点又在启用新列之后才记。现在标题至少 180 像素，放不下时省去次要的列，恢复点先记。
- 发现：1.7.3。用窄窗口套用布局，再恢复。
- 测试：`tests/view-groups.test.cjs › the recommended layout writes a width for every resizable column`、`tests/view-groups.test.cjs › the first recommended layout can be undone to before its columns existed`

### 换列布局后，列名和内容被截断

- 原因：每一列没有最小宽度。现在每列有最小和合适的宽度，放不下的列不显示，并在提示里写出名字。
- 发现：1.7.4 之后的开发分支。
- 测试：`tests/layouts.test.cjs › in a narrow list the line names the columns that found no room`、`scripts/ui-probe.js › layouts.titleKeepsItsRoom`、`scripts/ui-probe.js › layouts.everyHeaderCanBeRead`

### 给分类设的专用布局，在启动后的第一个列表和新标签页里不生效

- 原因：列表还没画好就去查它的列。只查宿主的方法，第一个列表没好时等它好了再问一次。在那里换布局，还会改到所有分类。
- 发现：列布局开发分支。重启后直接看第一个列表，再开一个新标签页；先切换分类就看不出来。
- 测试：`tests/column-sets.test.cjs › the first list after a start has the layout of its collection`、`tests/column-sets.test.cjs › Zest that comes while the first list is on its way asks again`、`scripts/phase-e-probe.js › layout.placeHasItsOwnColumns`

### 同一毫秒里新建的两个布局只剩一个

- 原因：编号只有 1296 种后缀，会重复，后一个覆盖前一个。后缀加长到八位。
- 发现：列布局开发分支，由测试偶尔失败发现。
- 测试：`tests/config-ids.test.cjs › things made in the same millisecond have IDs of their own`

## 侧栏的区块

- 都查：`tests/every-section.test.cjs › in every section, content that comes late moves nothing below it, for as long as it is there`、`tests/every-section.test.cjs › every setting that a section reads draws it again`、`tests/pane-closing.test.cjs › closing a section doesn't scroll the item pane`
- 发布前看：刚打开 PDF 就点开“判断依据”，再收起、展开：标题不从指针下跑开。选一篇作者和机构都很多的论文，把侧栏收到最窄看一遍。
- 相关：`src/panes`、`src/kit/sections.ts`、`src/ui/paneStyles.ts`

### 刚打开就点“判断依据”，标题随后被推走八百多像素

- 原因：上方的列表晚到，把下面的内容推走；浏览器本来会保持位置，Zotero 关掉了它。区块变高或变矮时补上同样的距离，滚动途中等它停下再到目标一次。
- 发现：2.0.1，Zotero 10 和 11。必须在列表加载完之前点，加载完再点看不出来。
- 测试：`tests/every-section.test.cjs › in every section, content that comes late moves nothing below it, for as long as it is there`、`tests/pane-growing.test.cjs › the section that was pressed stays under the pointer until the user scrolls`

### 点侧栏图标去“判断依据”，标题在错位处停留 0.2 到 0.8 秒

- 原因：以前等滚动停下才纠正。现在列表一到，同一帧就补上距离，再滑向新的位置。
- 发现：2.1.0，Zotero 10 和 11。位置要用 `IntersectionObserver` 量；`requestAnimationFrame` 里量到的是补偿之前、没有画出来的位置。
- 测试：`tests/pane-growing.test.cjs › on the way to a section a list that comes late pushes nothing away, and the way goes on`

### 收起区块时，整个侧栏自己往上滚几百像素

- 原因：收起后下面的内容不够高，滚动位置被压回。收起时借用 Zotero 自己的末尾留白。
- 发现：2.0.1，Zotero 10 和 11。侧栏滚到靠下的位置再收起。
- 测试：`tests/pane-closing.test.cjs › closing a section doesn't scroll the item pane`

### 机构较多的论文，“判断依据”的版面挤坏

- 原因：“全部机构”按钮插在标签和内容之间，把内容挤进标签列。按钮放到内容之后，标签以外的都在第二列。
- 发现：2.0.0 发布前。选一篇机构很多的论文。
- 测试：`tests/pane-authors.test.cjs › of many institutions three show, one of each part among them, and none loses its part`、`scripts/phase-e-probe.js › info.labelsAndValuesShareOneGrid`

### 在设置里改了期刊字段、作者写法或标签规则，侧栏仍是旧样子

- 原因：侧栏只在清单上的设置变化时重画，清单漏了十几项。补齐，并由测试逐项核对侧栏读过的设置。
- 发现：2.1.0 之后，由检查每个区块的测试发现。开着侧栏改设置，不要换文献。
- 测试：`tests/every-section.test.cjs › every setting that a section reads draws it again`

### 刷新被引数后看不到进度和结果

- 原因：按钮没有状态，结果没有留下。刷新时按钮停用，结果留在面板里。
- 发现：1.7.3。
- 测试：`tests/pane-info.test.cjs › bringing the numbers up to date says that it runs, and how it ended`

### 点“填写 DOI”没有反应，图书也有这个按钮

- 原因：标签行和输入框带同一个字段名，先找到的是标签行。只找能编辑的那个；没有 DOI 字段的类型不显示按钮。
- 发现：1.7.4 之后的开发分支。选一篇没有 DOI 的论文和一本图书。
- 测试：`tests/pane-info.test.cjs › without a DOI the pane says what is missing and brings the reader to the field`

### 同一篇文献再次收到通知后，标注上的按钮失效

- 原因：Zotero 不会重画同一个条目，按钮却被当成旧的。同一篇不重新接手。
- 发现：1.7.4 之后的开发分支。
- 测试：`tests/annotation-actions.test.cjs › told of the same paper once more, Zotero draws nothing: the buttons still work`

### 摘要译文显示原始标记

- 原因：译文里的标记原样显示。按受限的规则画出来，嵌入的内容不执行。
- 发现：1.1.2。
- 测试：`tests/pane-abstract.test.cjs › a translation in Markdown becomes headings, emphasis and lists, and never live HTML`

### 翻译摘要时切到别的标签页，译完再回来，侧栏仍停在“正在翻译”

- 原因：侧栏不在前面时，Zotero 只记下需要重画，切回同一篇后不再补做。切换标签页后检查这个记号，再重画。
- 发现：2.1.0 之后的开发分支，Zotero 10 和 11。翻译还没完时切走，译完再切回。
- 测试：`tests/pane-abstract.test.cjs › what ended while another tab was in front is there when the paper is back`

## 颜色和版面

- 都查：`tests/semantic-theme.test.cjs › every label can be read in both themes, pointed at or not`、`tests/semantic-theme.test.cjs › stylesheets are whole, define what they use and show the keyboard's place`
- 发布前看：改过的页面在深色、浅色、宽窗口和窄窗口里各截一张：没有重叠、半行字、看不清的字和彩色长竖条；空隙不过大。
- 相关：`src/ui`、`src/kit/palette.ts`、`src/kit/accent.ts`、`src/workbench`、`src/settings`、`addon/content`

### “已选”栏（现在的“未归类”）的彩色竖线压在文字上

- 原因：标注卡片用的 `--zest-pad` 只在侧栏定义，缺了它整条内边距失效。在这一栏补上定义。
- 发现：2.0.0，用户截图。
- 测试：`tests/semantic-theme.test.cjs › the cards of 标注 have every measure they use in the workbench, too`

### 窄窗口里，“生成 Zotero 笔记”下面露出半行字

- 原因：按钮栏下面还留着一段内边距，滚动的文字从那里露出来。按钮栏贴住底边；这一栏后来改为“未归类”，只有列表滚动，按钮在它下面。
- 发现：2.0.0，用户截图。窄窗口，条目要多到能滚动。
- 测试：`tests/semantic-theme.test.cjs › the buttons of 未归类 stand at the very bottom: no line of text shows below them`

### “逐条”里的长标题在右端硬截断，没有省略号

- 原因：多行时用的 `-webkit-line-clamp` 留在了单行的样式里，Zotero 就不画省略号。单行时写 `none`。
- 发现：2.1.0，Zotero 10 和 11，看截图。
- 测试：`tests/synthesis-page.test.cjs › a title on one line ends with an ellipsis: no rule for several lines is left on it`

### 同一强调色在主窗口与设置窗口深浅不一

- 原因：深浅比例写了两处。只写在色板一处，各窗口共用。
- 发现：2.0.0 重新设计时，由测试发现。
- 测试：`tests/semantic-theme.test.cjs › the accent is drawn the same way in every window, lighter in the dark`

### 侧栏的次要文字在悬停的行上偏浅，也不跟随 Zotero 的密度

- 原因：各处各写一种灰。统一用色板里的 `NOTE`，紧凑密度时收窄行距。
- 发现：2.0.0 发布前。
- 测试：`tests/semantic-theme.test.cjs › small print is dark enough, and the side pane follows Zotero's density`

### 工作台的工具栏在窄窗口里放不下，筛选和搜索被挤出窗口

- 原因：按窗口宽度猜哪些字放得下，而英文比中文长。改为量过再让位。
- 发现：1.7.4 之后的开发分支。用英文界面和窄窗口。
- 测试：`tests/workbench-pages.test.cjs › a bar without room gives way step by step and gets everything back`、`scripts/ui-probe.js › workbench.everyPageFitsANarrowWindow`、`scripts/phase-e-probe.js › workbench.theFullestBarFitsEveryWindow`

### 英文界面里，“证据综合”的工具栏在 560 像素宽的窗口里超出右边

- 原因：三个视图和“对照、逐条”两组切换的英文名较长，又没有图标可以让位，排在一起不能换行。放不下时，每一组工具也可以换行。
- 发现：证据综合重做时，没有发布过，Zotero 11。要用英文界面，并切到“标注”；只看中文界面发现不了。
- 测试：`scripts/ui-probe.js › workbench.everyPageFitsANarrowWindow`

### 中文问题换行后，最后一行只剩“吗？”

- 原因：Zotero 所用的 Gecko 不支持 `text-wrap: pretty`，写了也不起作用。改为把最后五个字放在一起，不在其中换行。
- 发现：证据综合重做时，没有发布过。问题要长到换行才看得出。
- 测试：`tests/synthesis-questions.test.cjs › the last characters of a question in Chinese stay on one line`

### 设置页里的链接与说明文字同色，看不出能点

- 原因：深浅比例在根元素上，所选颜色却写在里面，取不到值。颜色也放到根元素。
- 发现：2.0.0。
- 测试：`tests/settings-colors.test.cjs › any other colour can be the accent; then none of the six is on`

### 设置的示例里，各等级的分区标签全是灰色

- 原因：示例期刊没有先推断等级。与真实期刊走同一段代码。
- 发现：2.0.0 重新设计时，由测试发现。
- 测试：`tests/settings-colors.test.cjs › only the column that a setting changes is pointed at`

### AI 设置同时显示所有服务的输入框

- 原因：行布局盖过了 `hidden`。设置页里 `hidden` 优先。
- 发现：1.7.4 之后的开发分支，Zotero 10 和 11。
- 测试：`scripts/preferences-probe.js › preferences.onlyChosenAIServiceShown`

### 在设置里搜索“百分位”，六组全部展开

- 原因：Zotero 的搜索以整个窗格为单位。由 Zest 只留下有这个词的行。
- 发现：1.7.4 之后的开发分支。
- 测试：`tests/settings.test.cjs › Zotero's search leaves the lines with the word, and unfolds those that have it inside`、`scripts/preferences-probe.js › preferences.searchLeavesOnlyLinesWithTheWord`

### 标签树切换后，原生标签互相重叠

- 原因：没有等 Zotero 接管布局就量位置。还原容器后，等它接管再量。
- 发现：1.4.8 和 1.4.10。反复切换两个标签页；只查元素在不在发现不了。
- 测试：`tests/tags-tree-ui.test.cjs › Zotero's tags are measured again when they come back, however they do`、`scripts/phase-e-probe.js › tagpane.nativeWidthsRecoverAfterHiddenRender`

## 每一个在线来源

- 都查：`tests/boundaries.test.cjs › requests leave only from the files that keep the limits and the secrets`
- 发布前看：更新一批论文的被引和期刊数据，途中断网，再恢复：其余来源继续，提示写明是谁并能关掉。逐个来源看有没有回应；一直不回应的，查它是不是已经停用。
- 相关：`src/core/http.ts`、`src/core/secrets.ts`、`src/cite`、`src/rank`、`src/authors`、`src/modules/bulk.ts`、`src/works`

### 停刊或两年没有文章的期刊，影响因子显示 0.00

- 原因：OpenAlex 没有数据时也返回 0。0 不再当作数值，旧缓存里的也不显示。
- 发现：2.1.0 之后，用真实文献逐页检查时发现。
- 测试：`tests/rank.test.cjs › a journal without papers of the last two years has no figure, rather than 0.00`

### 利益冲突声明被列为作者机构

- 原因：出版社把声明写在了地址栏里，来源照样返回。认出这类声明并去掉，旧缓存里的也不显示。
- 发现：2.1.0 之后，用真实文献逐页检查时发现。
- 测试：`tests/authorship-details.test.cjs › a declaration in the place of an address is no institution, not even from the cache`

### 更新上千篇的被引时，一个来源连不上，后面的文献全部搁下，红色提示关不掉

- 原因：一个来源不回应就停下整批，提示也不写是谁。现在只避开没有回应的来源，一分钟后再问；提示写明来源，并能关掉。
- 发现：2.0.1，用户截图。断网或限速时才看得到。
- 测试：`tests/bulk.test.cjs › one source falling silent leaves the papers to the other`、`tests/bulk.test.cjs › a source that can't be reached is asked again after a minute, in the same run`、`tests/bulk.test.cjs › a journal source that recovered from one hiccup does not end the run`、`tests/notices.test.cjs › what went wrong can be sent away; a line that leaves by itself has no cross`

### 断网时每换一篇文献，每个来源都试三次

- 原因：每个请求各自重试，不知道同一网站刚刚连不上。三次都失败后，一分钟内只试一次，连上就恢复。
- 发现：2.0.0 发布前。
- 测试：`tests/network.test.cjs › offline, a host that can't be reached gets one try per request until it answers`

### 限流被当作没有结果

- 原因：限流的回答存进了“查不到”的缓存。限流保留退避状态，只有真的没有才存。
- 发现：1.4.6 及更早。
- 测试：`tests/network.test.cjs › keyed Semantic Scholar throttling is not saved as a six-hour citation miss`、`tests/network.test.cjs › only true missing records enter the HTTP negative cache`

### 密钥可能进入请求日志

- 原因：带密钥的请求走了 Zotero 会记日志的通道。带密钥的请求避开它。
- 发现：1.4.6 及更早，由读代码发现。
- 测试：`tests/network.test.cjs › keyed and ordinary requests classify HTTP and transport outcomes identically`、`tests/boundaries.test.cjs › requests leave only from the files that keep the limits and the secrets`

### Zotero 11 上换不掉也删不掉已保存的密钥，新密钥以明文写进设置

- 原因：Zotero 10 只有 `removeLogin`，Zotero 11 只有 `removeLoginAsync`。按现有的那个调用；登录管理器不收时不保存，也不写进设置。旧版留下的明文在启动时移走。
- 发现：1.7.4。两个版本的 Zotero 都要换一次、删一次。
- 测试：`tests/secrets.test.cjs › a key is saved, replaced and removed, and is in no preference`、`tests/settings-keys.test.cjs › a key that can't be saved is saved nowhere; it stays in the field, and red words say so`、`scripts/phase-e-probe.js › secrets.savedReplacedAndRemoved`、`tests/whole-plugin.test.cjs › a key that 1.7.4 left in the clear is moved at start`

### 没有填密钥时，AI 按钮先读完全文才报错

- 原因：先收集内容，后查密钥。先查密钥，缺少时直接给出前往设置的按钮。
- 发现：2.0.0 重新设计时，由测试发现。
- 测试：`tests/ai.test.cjs › without a key the way to the settings comes first, and nothing is collected`

### 选了 Ollama 的云端模型，发送前仍写“内容不会离开本机”

- 原因：云端模型也用本机的地址，只看地址分不出来。改为看模型：名称带 cloud，或 Ollama 的模型列表里有 `remote_host`，就写明会发到它的云端；问不到时不作保证。
- 发现：2.1.0 及更早。选一个云端模型，看发送前的说明。
- 测试：`tests/ai.test.cjs › a cloud model of Ollama is not said to stay on this computer`

### 没有问到本机的模型，发送时却自己选了一个

- 原因：模型名为空时，真正发送的那一步会再查一次，取列表里的第一个。发送前没有写明是哪个，选中的若是云端模型，内容就离开了本机。改为查不到就写明原因；按“发送”只再查一次，查到后写出模型和去向，再按一次才发。发送的那一步不再选模型。
- 发现：2.2.0 及更早，由读代码发现。确认时 Ollama 没有运行，随后才启动，就会遇到。
- 测试：`tests/ai-bar.test.cjs › where no model is known, Send looks again and asks again, and chooses none`、`tests/ai.test.cjs › without the name of a model nobody is asked`

### 草稿里没有出处的数字通过了核对，写得对的句子反而不显示

- 原因：核对只看数字在不在原文里，不看单位、倍数和“多数”“三项中的两项”这类说法，中文数字和英文数词也没有换算；撇号被当成引号。现在数字连同单位核对，数词和倍数先换算，篇数按文献数，引号要成对。用一组写对的和写错的句子逐句对照。
- 发现：接入 AI 起草时，用六十个句子对照，没有发布过。含义写反，核对不出来，界面上会提醒。
- 测试：`tests/ai-claims.test.cjs › numbers, names and quotes have to be in the passages; what they mean isn't seen`

### 复制提示词后直接粘贴，提示词被当成“没有发现遗漏”的回答

- 原因：提示词里带着格式说明，也是一段 JSON，读得出对象，只是没有要的字段，于是当成空的结果。改为缺少要求的字段就不算回答。
- 发现：2.2.0 及更早。边写边收时在 Zotero 里实测发现。
- 测试：`tests/ai.test.cjs › the question on the clipboard is not taken for an answer that found nothing`、`tests/synthesis-suggestions.test.cjs › by copy and paste it is forty at a time, and the line names what is really sent`

### 本机已有分区，仍去问 easyScholar

- 原因：下载过的表没有算作已回答。没有空缺就不联网，缓存只存联网查到的。
- 发现：2.0.0。数请求次数。
- 测试：`tests/journal-tables.test.cjs › a journal the tables have asks nobody: not on an update, not while browsing, not in a batch`

### 2.0.0 记错的中文期刊要等 30 天才会重查

- 原因：旧的结果照样算数。查询规则版本加一，只让缺少结果的中文刊名重查一次。
- 发现：2.0.0。从 2.0.0 升级，全新安装看不出来。
- 测试：`tests/journal-tables.test.cjs › what 2.0.0 lost of a Chinese journal is asked for again, once; other old answers stand`

### OpenAlex 当天的额度用完后，免费的单篇查询也停到第二天

- 原因：单篇和列表共用一条“先别问”的记录。现在分开，只有列表等到第二天；旁边的 2.1.0 记在整个主机名下的停顿也不再挡住单篇。
- 发现：2.1.0 之后，由读代码发现，按官方说明用替身重现，没有真的用完额度。
- 测试：`tests/network.test.cjs › when OpenAlex has given out all lists of the day, only lists without a key wait for the next`、`tests/network.test.cjs › single records are asked for although an older copy of the other plugin made all of OpenAlex wait`

### OpenAlex 密钥无效，更新时清掉期刊已存的数据，奠基文献也查不了

- 原因：所有请求都带密钥，被拒绝又当作没有收录。单篇免费，不带密钥；列表被拒绝时不带密钥再问一次。
- 发现：2.1.0 之后，发布前审阅时用替身重现。
- 测试：`tests/network.test.cjs › only lists need the key for OpenAlex: for a single record nobody looks it up`、`tests/network.test.cjs › a list whose key is refused is asked for without it, and a wrong key isn't sent again`

### 来源出错时更新期刊，已存的数据被清掉，或一个月内记成没有

- 原因：取数的函数把“没有回答”和“没有收录”都写成空。没有回答算失败，留着原来的数字；404 才算没有收录。
- 发现：2.1.0 及更早，用替身重现。OpenAlex 被拦下、easyScholar 密钥失效都会这样。
- 测试：`tests/rank.test.cjs › OpenAlex failing is not OpenAlex having nothing: what it said before stays`、`tests/rank.test.cjs › a refused easyScholar key does not take away what easyScholar said before`、`tests/bulk.test.cjs › a journal that a source refused to answer for counts as failed, not as updated`

### 登录管理器锁着时删除的密钥，解锁后把 Refs 里新填的也删掉

- 原因：只记着还欠一次删除，不知道是哪一个。另外记下删除的时间，更晚存入的留下；设置里只有时间，没有密钥。
- 发现：2.1.0 之后，发布前审阅时用替身重现。
- 测试：`tests/secrets.test.cjs › a removal still owed takes the old key, not one saved in Refs since`、`scripts/phase-e-probe.js › secrets.timeOfAKeyIsKnown`

### 只有 PubMed 编号的论文，刷新被引数总是“未找到”

- 原因：默认的来源都只认 DOI，其实谁也没问。OpenAlex 也按 PubMed 编号查。
- 发现：2.1.0 及更早。选一篇没有 DOI、有 PMID 的文献。
- 测试：`tests/citations.test.cjs › a paper with only a PubMed ID (${field}) is asked about at OpenAlex`、`tests/citations.test.cjs › OpenAlex is asked first, and Crossref only for what it doesn't have`

### “获取摘要”显示暂未找到，OpenAlex 其实有

- 原因：Crossref 多半没有摘要，同时有 DOI 和 PMID 时还会跳过。最后问 OpenAlex；编号对不上或缺词的不采用。
- 发现：2.1.0 及更早，用 130 篇真实论文对照，20 篇如此。
- 测试：`tests/abstract-source.test.cjs › OpenAlex is asked last, and its words are put back in order`、`tests/abstract-source.test.cjs › what OpenAlex has is taken only when it is this paper, and whole`、`tests/abstract-source.test.cjs › for a paper with both identifiers only a conflict between them keeps OpenAlex from being asked`

## 匹配和合并

- 都查：`tests/rank.test.cjs › unverified abbreviations and acronym subtitles stay unmatched instead of inventing aliases`、`tests/author-identity.test.cjs › surname substrings and romanisation subsequences are not identity evidence`、`tests/holdings.test.cjs › the same title by someone else is another work, as it is for Refs`
- 发布前看：随手核对十本期刊的分区和影响因子，中文、缩写刊名各有几本；再点一位常见姓名的作者，看列出的论文是不是同一个人的。
- 相关：`src/rank`、`src/authors`、`src/works`、`src/kit/names.ts`

### 刊名变体漏配，或相似刊名被合成一本

- 原因：只比较刊名的主干。保留有意义的副标题，先核对 ISSN 和已核实的别名，冲突时不合并。
- 发现：1.0.10、1.4.6 和 1.4.9。
- 测试：`tests/rank.test.cjs › journal identities keep significant parenthetical words and dedupe alternate titles by ISSN`、`tests/rank.test.cjs › same base title with different ISSNs never shares ranks, even after a legacy cache entry`

### 作者“王伟”与“王伟明”合为一人

- 原因：把单个汉字当成了名字的首字母。中文名须完全一致才合并。
- 发现：1.7.2 及更早。
- 测试：`tests/author-identity.test.cjs › a one-character Chinese given name is a full name, not an initial`

### 同名但作者不同的文献，被当作“文库已有”

- 原因：只按标题和年份认。再核对第一作者，不知道作者时不作判断。
- 发现：2.0.0 发布前，和 Refs 的结论不一致时发现。
- 测试：`tests/holdings.test.cjs › the same title by someone else is another work, as it is for Refs`

### 中文期刊查到的北大核心丢失

- 原因：OpenAlex 给出拼音刊名，再用拼音去问 easyScholar，盖掉了前一次的答案。只用文献上的刊名问一次。
- 发现：2.0.0。用有 ISSN 的中文期刊。
- 测试：`tests/journal-tables.test.cjs › a Chinese journal is asked for by the title on the paper, whatever OpenAlex calls it`

### 两个来源、两个年份的分区拼在一本期刊上

- 原因：每个字段各取先到的值。一个字段只认一个来源，按来源的先后取。
- 发现：2.0.0。逐个来源断开和移除，核对显示的值。
- 测试：`tests/journal-tables.test.cjs › tables come and go without taking along what was looked up`、`tests/journal-tables.test.cjs › a mistyped ISSN never mixes the values of two journals`

### 下载分区表后，自己的期刊表不生效

- 原因：谁先导入谁先作答，下载的表排在了前面。现在下载的表总排在自己导入的之后，与先后无关。
- 发现：1.7.4 及更早，核对教程时发现。先下载、后导入才看得出。
- 测试：`tests/showjcr-storage.test.cjs › a table of one's own waits for startup indexing and answers before ShowJCR, after a reload too`、`tests/journal-tables.test.cjs › one's own table answers first, field by field, and links nothing`

### 下载分区表后，自己只有刊名的表查不到写缩写刊名的文献

- 原因：只按文献上的写法查。按 ISSN 认出期刊后，用表里的刊名再查。
- 发现：分区表开发分支，由架构复核发现。
- 测试：`tests/journal-tables.test.cjs › one's own list by title only is still found for an abbreviated paper once the tables are here`、`tests/journal-tables.test.cjs › easyScholar is asked for a journal's confirmed title, also when the tables know it`

### 选“中科院优先”再补上影响因子，显示的却是新锐

- 原因：这串字段恰好是旧版默认值，被当成没有改过。旧默认值只在升级时清一次。
- 发现：1.4.5 之后到 2.0.0。
- 测试：`tests/rank-display.test.cjs › a list with CAS in it is the reader's own, whatever else is in it`、`tests/whole-plugin.test.cjs › an older version's list with CAS goes once; the same list written later is the reader's`

## 用户写下的东西

- 都查：`tests/boundaries.test.cjs › the user's Extra is written only where the other lines are kept`、`tests/extra.test.cjs › replacing and deleting an owned key preserves every untouched line and ending`
- 发布前看：在测试文库里改状态、评级、札记和标签，再撤销：“其他”字段里别的内容一个字没变。
- 相关：`src/utils/extra.ts`、`src/cite/extraFormat.ts`、`src/synthesis`、`src/reading`、`src/tags`、`src/panes/readingSection.ts`、`src/modules`

### “其他”字段里的文字、换行或自定义状态被改写

- 原因：整段重新拼过再写回。只替换明确属于本功能的那一行，自动状态只处理内置的值。
- 发现：1.7.1 及更早。
- 测试：`tests/extra.test.cjs › replacing and deleting an owned key preserves every untouched line and ending`、`tests/reading.test.cjs › crossing the reading threshold only advances supported statuses and opted-in blanks`

### 私人简记随 BibTeX 和 CSL JSON 导出

- 原因：只去掉了一种写法，同时有 `rate:` 和 `Rating:` 时漏掉一行。导出的副本去掉状态、评级和简记的全部写法，条目本身不变。
- 发现：1.7.2 及更早。
- 测试：`tests/export-patch.test.cjs › every spelling of an owned line is stripped, other fields are not`

### 札记只有点“保存”才写入，换一篇就丢了刚打的字

- 原因：只听 change 事件，重绘过的输入框不再触发它。离开输入框、换文献、关窗口都保存；失败时字留在原处。
- 发现：1.7.4 之后的开发分支。
- 测试：`tests/pane-reading.test.cjs › typing is saved when the field is left, whatever was drawn in between`、`tests/pane-reading.test.cjs › a field that goes away with the caret in it is saved, and for its own paper`

### 一行文字保存失败后再存一次，仍显示上一次的失败

- 原因：上一次的结果没有清掉。开始保存前先清除。
- 发现：2.0.0 重新设计时，由测试发现。
- 测试：`tests/pane-reading.test.cjs › a line that can't be saved keeps its text, says so, and can be tried again`

### 保存“其他”字段时改用处标签，标签的改动消失

- 原因：Zotero 保存结束时丢掉保存期间的改动。对同一条目的写入排队。
- 发现：1.7.4 之后的开发分支。
- 测试：`tests/pane-reading.test.cjs › in the notes a field is saved when it is left, a use when it is chosen`

### 标签分支的颜色误用于前缀相同的标签；取消颜色时丢了 Emoji，改名后丢了样式

- 原因：按开头几个字匹配。按分隔符匹配整段，颜色与 Emoji 分别继承，改名成功后复制规则。
- 发现：1.7.2 及更早。
- 测试：`tests/tag-rules.test.cjs › a branch rule covers its descendants, not tags that share its first letters`、`tests/tag-rules.test.cjs › a renamed branch keeps its style and never overwrites the target's`、`tests/tag-rename.test.cjs › a new branch name containing $ is used literally`、`tests/tag-rules.test.cjs › colour and emoji are inherited and cleared independently`

### 证据综合的文件有一次没读出来，就被当作损坏移走，换成了旧的备份

- 原因：读取失败和内容损坏走了同一条路。读取失败先再试两次，仍不行就不动原文件，也不写入，并在页面上说明；只有内容解析不了才另存。Zest 的设置文件也是这样。
- 发现：证据综合重做时，由代码审查发现，没有发布过。文件被别的程序占用时才会遇到。
- 测试：`tests/synthesis-store.test.cjs › a file that only can't be read just now is not damaged: it is tried again, then left alone`、`tests/config-write.test.cjs › a configuration that only can't be read just now stays where it is, unwritten`

### 正在生成带图片的笔记时退出 Zotero，留下一条只有图片的空笔记

- 原因：没有人等它写完，正文是最后写的。退出和停用时等它写完，最多约 10 秒；来不及就删掉写了一半的笔记。
- 发现：证据综合重做时，由代码审查发现，并在 Zotero 10 和 11 里重现，没有发布过。标注里要有几十张图片。
- 测试：`tests/synthesis-note.test.cjs › Zotero waits for a note when it closes, and takes away one that takes too long`

## 阅读数据库

- 都查：`tests/reading-schema.test.cjs › every query boundary rolls back or leaves an untouched v1 database and can retry`、`tests/reading.test.cjs › a failed max import leaves memory unchanged and retry persists every row`
- 相关：`src/core/db.ts`、`src/reading`

### 迁移中断、导入失败或重试时，写入一部分或重复计时

- 原因：数据和版本标记不在同一个事务里。迁移前备份，同一事务提交，失败的增量回到待写队列。
- 发现：1.4.6 及更早。
- 测试：`tests/reading-schema.test.cjs › backup and commit failures leave data unchanged`、`scripts/reading-schema-probe.js › failed marker rolls back all original rows`、`scripts/phase-e-probe.js › reading.retryPersistsExactlyOnce`

### 启动时停在“正在检查数据库完整性…”

- 原因：上次的阅读记录还有一部分没并入数据库（WAL 文件非空）时，Zotero 会锁住窗口检查阅读库，检查完却没有解锁。记住这次检查的进度标识，结束后交还；经过见下文。
- 发现：1.0.8 到 1.7.1。要带着非空的 WAL 文件启动，正常退出后再启动看不出来。
- 测试：`tests/reading-schema.test.cjs › the reading DB returns its startup progress token after the check, even with a prior owner`、`scripts/phase-e-probe.js › lifecycle.walCheckReleasesPane`、`scripts/installed_gate.py › validate`

### 导入的记录声称有二十亿页，界面卡住

- 原因：画一行就逐页循环。只走真正读过的页。
- 发现：2.0.0 重新设计时，由测试发现。
- 测试：`tests/heat.test.cjs › a record that claims two billion pages is drawn as fast as any other`

## 启动、停用和更新

- 都查：`tests/whole-plugin.test.cjs › it starts in every window, and when it is switched off nothing is left`、`tests/whole-plugin.test.cjs › a new copy takes over from the old one, and the old one takes nothing of it away`
- 发布前看：在 Zotero 10 和 11 里，从上一个正式版用 Zotero 自己的更新装上，插件窗口一直开着：图标、三个侧栏标题、右键菜单和工具栏都是新的，停用再启用也正常。和 Refs 一起再装一遍。
- 相关：`src/hooks.ts`、`src/index.ts`、`src/features.ts`、`src/kit/features.ts`、`addon/bootstrap.js`、`addon/manifest.json`、`zotero-plugin.config.ts`

### 更新时，旧版清掉了新版的列、接口和其他插件加的东西

- 原因：谁退出谁就全部恢复原样。只拆除自己仍持有的；Zotero 清理后，新实例重新登记。
- 发现：1.0.0 和 1.0.2 之前。要从旧版原地更新，全新安装看不出来。
- 测试：`tests/whole-plugin.test.cjs › a new copy takes over from the old one, and the old one takes nothing of it away`、`tests/lifecycle.test.cjs › outgoing copy removes only its own tag and column menu nodes`

### 更新后列和侧栏恢复了，标题列的加粗却没有回来

- 原因：重新登记列时先卸下旧的列，标题装饰随之拆掉。登记完成后重新装上。
- 发现：1.7.4 之后的开发分支，由整体测试发现。
- 测试：`tests/whole-plugin.test.cjs › a new copy takes over from the old one, and the old one takes nothing of it away`、`tests/features.test.cjs › Zotero's sweep in the middle of the start brings back what was there`

### 从旧版更新后，重启前侧栏标题和右键菜单是旧文字或空白，工具栏是旧图标

- 原因：窗口不再重读同名的文案文件，图标按地址缓存。先移除旧链接再加自己的，图标地址带上版本号。
- 发现：1.7.4 更新到 2.0.0 之前。
- 测试：`tests/whole-plugin.test.cjs › after an older version, the words and pictures are those of this one`

### 开着插件窗口更新，插件列表里一直是旧图标

- 原因：清单里的图标地址不随版本变，Zotero 按地址缓存。地址带上版本号，Refs 一并改了。
- 发现：2.0.1，用户发现。全程开着插件窗口；关掉再开就看不出来。
- 测试：`tests/startup-files.test.cjs › the list of plugins asks for the icon of this version`

### 退出后插件又重新登记

- 原因：退出后还有延迟的回调。退出前停掉它们。
- 发现：1.0.8 之前。
- 测试：`tests/whole-plugin.test.cjs › when Zotero quits, what it sweeps away is not registered again`、`tests/whole-plugin.test.cjs › it starts in every window, and when it is switched off nothing is left`、`scripts/phase-e-probe.js › lifecycle.appShutdownStopsSweepRecovery`

### Zotero 刚启动就退出，一分钟后进程被强制结束

- 原因：Zotero 等全部插件启动完才登记退出通知，数据库没有人关。现在也直接听 Gecko 的退出通知。
- 发现：2.0.0 发布前，Zotero 11。
- 测试：`tests/whole-plugin.test.cjs › Zotero ends before it has told its plugins: the database is closed, once`、`tests/whole-plugin.test.cjs › a Zotero that is already closing starts nothing`

### Linux 上刚启动就退出，偶尔崩溃

- 原因：是 Zotero 自己的问题：它更新自带的转换器，没更新完就关库。不装插件 120 次也崩 32 次。Zest 先存好数据，再等它更新完，最多一秒。
- 发现：2.0.1 发布前。比较次数时要用同一份文库，不同的文库次数差很多。
- 测试：`tests/whole-plugin.test.cjs › closing waits a moment for Zotero's own files, after Zest has saved`、`tests/test_gate.py › test_early_quits_are_counted_and_cannot_be_left_out`

### 装过试用包的人收不到正式版

- 原因：两个包用了同一个版本号，Zotero 只在版本号更高时才更新。试用包要用比正式版低的版本号。
- 发现：2.0.0。
- 测不了：试用包不经过仓库里的检查，发出之前看一眼版本号。

### 安装包里露出没有填的占位符

- 原因：Refs 2.0.0 的设置页底部写着 `__buildTime__`：重写构建配置时漏了这个值。Zest 用同一种写法，查包时一并拦下。
- 发现：Refs 2.0.0，Zest 没有出过。
- 测试：`tests/test_gate.py › test_a_name_that_got_no_value_stops_the_package`

## 几个窗口、几个文库

- 都查：`tests/boundaries.test.cjs › nothing that has to outlive a window is made by one`、`tests/library-views.test.cjs › a filter in one library view leaves the other view of the window alone`、`tests/library-views.test.cjs › a library view that loads late gets everything the first one got, its order too`
- 发布前看：在 Zotero 11 的一个窗口里开两个文库标签页，再开第二个窗口：筛选、标签树和工作台各管各的，关掉一个不影响另一个。
- 相关：`src/host`、`src/views`、`src/tags`、`src/workbench/window.ts`

### 开着两个主窗口，关掉其中一个后，翻译一直等不到结果

- 原因：请求用的 `XMLHttpRequest` 和 `AbortController` 取自最近用过的主窗口。这个窗口关掉后，它的请求收不到结果、错误和超时，也停不下来。译文要等约 30 秒才报失败，这次请求占着的名额也不还。改从 Zotero 运行期间一直在的全局对象取（`src/kit/lasting.ts`）。用密钥的查询、密钥检查和 AI 请求里同样的写法一起改了。
- 发现：2.2.0，由读代码发现，再在 Zotero 10 和 11 里重现。要在译文回来之前关掉后开的那个主窗口。
- 测试：`tests/boundaries.test.cjs › nothing that has to outlive a window is made by one`、`tests/translate.test.cjs › the window that was in front may close: the answer comes, and stopping stops`、`tests/ai.test.cjs › a question can be stopped though the window that was in front has closed`、`tests/network.test.cjs › a request outlives the window that was the main one`

### 只读群组的标签菜单里，还能点重命名和删除

- 原因：菜单没有看文库能不能改。只读的文库里这两项停用。
- 发现：2.1.0 之后，逐页检查时发现。要有一个只读的群组文库。
- 测试：`tests/tag-rename.test.cjs › the tags of a group that may only be read can't be renamed or deleted`

### Zotero 11 同一窗口的第二个文库标签页，筛选和标签树只认第一个

- 原因：状态按窗口保存。改为按文库视图保存，后台标签页不计算，选中时补算。
- 发现：1.7.4，由读代码发现。
- 测试：`tests/library-views.test.cjs › a filter in one library view leaves the other view of the window alone`、`tests/tags-tree-ui.test.cjs › a library view in the background reads nothing until it is selected`、`scripts/phase-e-probe.js › libraryViews.separateState`

### 菜单开关总显示为已勾选

- 原因：Zotero 11 只看属性在不在，不看它的值。关闭时移除属性。
- 发现：1.7.4。
- 测试：`tests/tags-tree-ui.test.cjs › Zotero's menu has a way back; Zotero 11 reads a tick by its presence`

### “奠基文献”页在 Zotero 11 空白，生成的笔记没有放进当前分类

- 原因：用了 Zotero 11 已删除的接口，而测试里假的 Zotero 照旧接口编写。分类统一由 `src/host/library.ts` 读取。
- 发现：1.7.4 之后的开发分支。只跑单元测试发现不了，要在真实的 Zotero 11 里打开。
- 测试：`tests/library-views.test.cjs › the selected collection is read per view, and only when it stands alone`、`scripts/phase-e-probe.js › library.selectedRowsReadable`、`scripts/phase-e-probe.js › workbench.worksPageRenders`

### 从第二个窗口继续阅读，却跳回第一个窗口

- 原因：总去找第一个主窗口。导航和清理按所在的窗口进行。
- 发现：1.7.1。
- 测试：`tests/reading-page.test.cjs › of two windows each has its own workbench, which goes on without the other`、`scripts/phase-e-probe.js › workbench.locateUsesItsOwnWindow`

### 先开“我的文库”再进群组，群组的库内被引和本月读完数不出现

- 原因：群组的条目要等 Zotero 载入，之前读取会抛错。先等载入完，各文库分别统计。
- 发现：2.0.0 发布前，在有群组的真实文库里。
- 测试：`tests/shelf.test.cjs › finished this month counts marks and measured readings once, in every library`、`tests/shelf.test.cjs › a paper whose data isn't loaded is passed over, not fatal`

## 工作台

- 都查：`tests/workbench-pages.test.cjs › the last list never stands under the name of the next one`、`tests/workbench-pages.test.cjs › a repaint waits while the button is down, so the click finds its row`
- 发布前看：每一页都开一次：空的、几篇的、几百篇的各看一遍；和 Refs 一起装时，先选论文再开、开着再换、从别的页切来，“引文脉络”都跟着变。
- 相关：`src/workbench`、`src/works`、`src/annots`、`src/kit/messages.ts`

### 每年一月，“在读”里去年的日期都被截成“2026-…”

- 原因：日期只要不在今年就写上年份，列宽放不下。不足 11 个月的不写年份，列也加宽。
- 发现：2.1.0 之后，一月里逐页检查时发现。别的月份看不出来。
- 测试：`tests/table.test.cjs › a day is named no longer than it needs to be`

### 一篇超高被引的论文，让其他横条都缩成一个点

- 原因：横条以最大的数为满格。改为以九成文献以内的数为满格。
- 发现：2.1.0 之后，用真实文献逐页检查时发现。示例数据差距小，看不出来。
- 测试：`tests/table.test.cjs › one work that everybody cites leaves the other bars their length`

### 名字带 Jr. 或 III 的作者，只显示“Jr”

- 原因：把最后一个词当成姓。姓名后缀不算姓，写在逗号后面的也一样；全大写的 JR 仍当作名字的缩写。
- 发现：2.1.0 之后，用真实文献逐页检查时发现。
- 测试：`tests/table.test.cjs › a name is as short as it can be and still say who`

### 文库里选了论文，“引文脉络”页仍空白或写还没有选

- 原因：插件不属于任何窗口，用 `postMessage` 发出的消息没有来源，被对方忽略。写明来源再发；对方没应声时再说一次，回到工作台时重读选中的论文。
- 发现：2.0.0 正式发布前。测试里假的 Zotero 曾自己补上来源，因此没能发现。
- 测试：`tests/workbench.test.cjs › a page of Refs is shown in the workbench and is told which paper`、`tests/workbench.test.cjs › a paper chosen without a word from the library is taken over on return`

### 停用 Refs 后，它的标签页还在

- 原因：没有人在 Refs 离开时收掉它。每次用到都重新查 Refs 在不在。
- 发现：2.0.0 发布前。
- 测试：`tests/workbench.test.cjs › the page goes with Refs and comes back with it`

### 证据综合页一直显示正在加载

- 原因：等一个不会来的回调。页面可见时自己启动，失败可以重试。
- 发现：1.4.2。
- 测试：`tests/workbench.test.cjs › a page that fails or never loads says so and can be retried`

### 调整筛选后立即复制，得到的是旧结果；被动刷新又扩大了摘选

- 原因：输出时没有先同步筛选。以打开菜单时列出的为准，按标注身份保留摘选。
- 发现：1.4.11 和 1.5.0。
- 测试：`tests/synthesis-page.test.cjs › what is saved or copied is what was listed when the menu opened`、`scripts/phase-e-probe.js › matrix.passiveAdditionKeepsOneOfThree`

### 标注改了或删了，“未归类”里还是旧的

- 原因：“标注”视图不在前面时只记下要重读，却被当作已经处理；从别的窗口回来时也只更新前面的视图。未归类自己判断，每个视图返回时都重读。
- 发现：证据综合重做时，由代码审查发现，并在 Zotero 10 和 11 里重现，没有发布过。
- 测试：`tests/synthesis-upkeep.test.cjs › 未归类 follows the library beside every view, and on return`

### 个别附件读取失败，却显示完整

- 原因：失败的附件被悄悄跳过。读取不完整时有提示，并能重试。
- 发现：1.7.1 及更早。
- 测试：`tests/synthesis-page.test.cjs › a file that can't be read is said, the rest is shown, and a second try helps`、`tests/matrix-source.test.cjs › incomplete scans distinguish missing children and unreadable lists from linked URLs and empty files`

### 按问题生成的笔记里图片有两份，后写的正文丢失

- 原因：先存了带 `data:` 图片的正文，侧栏的编辑器抢先把图片导入一次。空笔记、图片和正文改用同一个通知队列，全部写完才通知；出错时删掉写了一半的笔记。
- 发现：证据综合重做时，由原型在 Zotero 里实测发现，没有发布过。侧栏里要开着这条笔记。
- 测试：`tests/synthesis-note.test.cjs › a picture becomes one file, and nobody hears of the note before`、`tests/synthesis-note.test.cjs › nothing is left of a note that fails halfway`、`scripts/phase-d-probe.js › synthesis.noteByQuestion`

### 生成笔记后看不到“已用 N 条标注生成笔记”

- 原因：保存笔记会刷新列表，把提示清掉。笔记的结果单独保留几秒。
- 发现：1.7.4 之后的开发分支，Zotero 10 和 11。
- 测试：`tests/synthesis-page.test.cjs › the picked passages become one Zotero note in the collection at hand`、`scripts/phase-d-probe.js › synthesis.noteConfirmed`

### “定位证据”总是失败，确认框画在看不见的侧栏里

- 原因：正文的取法不对，卡片只更新最后画的一张。正文由 Zotero 的 PDFWorker 提取，可见的卡片一起更新。
- 发现：1.7.4 之后的开发分支，Zotero 10 和 11。
- 测试：`tests/ai.test.cjs › page text comes from Zotero's PDF worker and keeps page numbers`、`tests/ai.test.cjs › one paper shown in two panes updates in both, whichever was drawn last`、`scripts/phase-e-probe.js › ai.nativePageText`

### 列表来得慢时，旧列表留在新范围的名称下

- 原因：换范围时没有清空。先清空，列表到达时才接过键盘，读者已在别处时不抢。
- 发现：2.0.0 重新设计时，由测试发现。
- 测试：`tests/workbench-pages.test.cjs › the last list never stands under the name of the next one`

### 把论文标为读完，“本月读完”的数字不变；开过午夜仍写“今天”

- 原因：只在打开时算一次。论文变化后重新计数，回到页面时核对日期。
- 发现：2.0.0 重新设计时，由测试发现。
- 测试：`tests/reading-page.test.cjs › a paper finished elsewhere counts above the list as soon as one looks`、`tests/reading-page.test.cjs › the day it is told from is today's, also after midnight`

## 点击和键盘

- 都查：`tests/workbench-pages.test.cjs › a repaint waits while the button is down, so the click finds its row`、`tests/pane-reading.test.cjs › no repaint cuts off a character that is being composed`
- 发布前看：只用键盘走一遍改过的界面，焦点的外框完整，没有被旁边的按钮盖住；再用拼音在输入框里打字，打到一半时让列表刷新。
- 相关：`src/tags`、`src/panes`、`src/workbench`、`src/ui/controls.ts`

### 刚打完字就点按钮，第一下没有反应；拼音打到一半被打断

- 原因：离开输入框引起保存和重绘，按钮在按下和松开之间被换掉。按住主键或输入法组字时推迟重绘。
- 发现：1.7.4 之后的开发分支。
- 测试：`tests/pane-reading.test.cjs › a button pressed right after typing takes that press; the save waits with its repaint`、`tests/pane-reading.test.cjs › no repaint cuts off a character that is being composed`、`tests/reading-page.test.cjs › what changes in the library changes here, without reading everything again`

### 按住右键后，列表不再刷新

- 原因：推迟重绘时把右键也算了进去。只有左键按住时推迟，并有时限。
- 发现：2.0.0 重新设计时，由测试发现。
- 测试：`tests/workbench-pages.test.cjs › a right click, or a release nobody heard of, never holds a repaint back for good`

### 搜索没有结果时按 N，或菜单开着时列表重绘，之后证据分布不再更新

- 原因：用一个标记记着“正在输入”，输入框却在看不见或已换掉的位置，没有拿到焦点，标记再也不清。改为看焦点是否真在输入框里；按 N 先清除搜索；菜单执行时按名称重新找位置。
- 发现：证据综合重做时，由代码审查发现，并在 Zotero 10 和 11 里重现，没有发布过。
- 测试：`tests/synthesis-upkeep.test.cjs › N after a search without a match asks in sight, and what comes later is drawn`、`tests/synthesis-upkeep.test.cjs › a menu does what it says also when all was drawn anew under it`

### 双击列表靠下的证据，打开的是另一段原文

- 原因：第一下单击展开原文并滚动，第二下落在别的段落上。双击打开第一下按住的那一段，单击仍立即展开。
- 发现：证据综合重做时，由代码审查发现，并在 Zotero 10 和 11 里重现，没有发布过。证据要靠近列表底部。
- 测试：`tests/synthesis-upkeep.test.cjs › a double click opens the passage that was pressed, whatever the first click brings under it`

### 重绘后键盘焦点丢失

- 原因：换掉的控件带走了焦点。重绘后焦点回到同名的控件，光标留在原处。
- 发现：1.7.4 之后的开发分支。
- 测试：`tests/pane-reading.test.cjs › a repaint gives the caret back to the field it was in, and only then`

### 工作台里按一次 L，定位执行两次

- 原因：Gecko 把框架里的按键再交给外层，外层又转给当前页。外层只处理在自己这里按下的键。
- 发现：2.0.0 发布前，检查脚本发出的按键；真实按键没有重现。
- 测试：`tests/reading-page.test.cjs › a key pressed in the page counts once, though Gecko tells the window around it too`

### 标签树还在读取时点第二个标签，这一次点击丢失

- 原因：读取期间不记点选。照常记下，读完后按全部已选的标签筛选。
- 发现：2.0.0 重新设计时，由测试发现。
- 测试：`tests/tags-tree-ui.test.cjs › a second tag picked while the first one is still being read counts too`

### 接受一条归类建议后，同篇的其他标注移到了列表下方

- 原因：“未归类”按每篇最先加入的那条标注排序，那条归类以后，整篇的位置就变了。现在已在列表里的文献保持原来的先后，撤销后也回到原位。
- 发现：接入 AI 归类时，在真实的 Zotero 里看到，没有发布过。加入时几篇文献的标注要交错。
- 测试：`tests/synthesis-suggestions.test.cjs › a paper keeps its place in 未归类 while its suggestions are decided`

### 关掉 AI 以后，正在进行的请求继续发送，A 和 X 仍会改动归类

- 原因：只在画页面时看一次开关。现在每次发送前和收到回答时都看；页面跟随开关，关掉就中断请求、收起建议和草稿，A 和 X 不起作用，打开后按钮立即出现。
- 发现：接入 AI 归类时，由读代码发现；归类没有发布过，定位证据在 2.2.0 里也会继续发送。
- 测试：`tests/synthesis-suggestions.test.cjs › switched off, the AI stops at once and its keys do nothing; switched on, it is there at once`、`tests/ai-bar.test.cjs › with the AI switched off, nothing more is sent`、`tests/synthesis-drafts.test.cjs › with the AI off a draft isn't there, and its keys do nothing`

### “未归类”换了目标问题，标注视图仍按原来的问题写“已归入”

- 原因：焦点移到另一条建议时，只更新了面板底部的目标问题，没有通知标注视图。
- 发现：接入 AI 归类时，没有发布过。
- 测试：`tests/synthesis-suggestions.test.cjs › 标注 says at once what an annotation is for the question at hand`

### 双击打开论文，却按标签筛选了列表

- 原因：第一下单击就响应。论文选中后标签才响应，并等过双击的间隔。
- 发现：2.0.0 重新设计时，由测试发现。
- 测试：`tests/labels.test.cjs › a double click opens the paper and filters nothing`、`scripts/ui-probe.js › labels.doubleClickFiltersNothing`

### 开启标签树后，Tab 键的焦点进入被隐藏的原生标签栏

- 原因：Zotero 仍按原来的次序跳转。只接管分类列表与工具栏之间的两次跳转。
- 发现：1.7.3。
- 测试：`tests/tags-tree-ui.test.cjs › Tab finds the tree where Zotero looks for its own hidden list`

### 按作者筛选后，看不出列表被筛选过

- 原因：筛选没有留下标记。列表上方保留一行提示和清除按钮。
- 发现：1.7.3。
- 测试：`tests/author-filter.test.cjs › a line stays above the list while the filter is on, and its button clears it`

## 文字

- 都查：`tests/words.test.cjs › words that readers turned down don't come back`、`tests/settings.test.cjs › in both languages everything there is to press or fill in has a name`
- 发布前看：改过的句子逐句读一遍：自然，说得准，没有生造的词，和 Refs 用同一个说法。
- 相关：`addon/locale`、`docs/guide.zh-CN.md`、`README.md`

### “还没有收”让人看不懂

- 原因：逐字写出来的说法，不符合使用习惯。文库里没有的文献一律叫“未在文库”。
- 发现：2.0.1，用户指出。
- 测试：`tests/words.test.cjs › words that readers turned down don't come back`

## 大量数据

- 都查：`tests/shelf.test.cjs › a long list lets other work in and stops once nobody wants it`、`tests/tags-tree-ui.test.cjs › walking a thousand tags touches two rows a step`
- 发布前看：这一版的新功能，在几千篇的真实文库里试一遍：打开、滚动、筛选都不停顿。

### 选中几千篇导出时，看不出还在运行

- 原因：没有进度，也不能停。长任务写明进度，可以停止，中间让出时间。
- 发现：2.0.0 重新设计时，由测试发现。
- 测试：`tests/synthesis-page.test.cjs › a very large export says that it is running and can be stopped`

### 标注里有几千个连续数字时，查找关键数字要一分多钟，界面卡住

- 原因：正则里不限次数的数字互相重叠，每个位置都从头再试。一个数最多认 9 位，名称和数字之间最多隔 70 个字符。
- 发现：证据综合重做时，由原型测试发现，没有发布过。
- 测试：`tests/key-figure.test.cjs › long rows of digits, names and signs take no time`

## 检查本身

- 都查：`tests/probes.test.cjs › what the probes call in Zest is there`、`tests/failures.test.cjs › a record with a fault is told what is wrong and what to do`

### 界面重做后，真机检查仍在找已经删掉的函数和元素

- 原因：真机检查只在发布前运行，平时没人知道它失效。每次提交都核对它用到的名称还在。
- 发现：2.0.0 重新设计时。
- 测试：`tests/probes.test.cjs › the classes and ids the probes look for are drawn by Zest`、`tests/probes.test.cjs › what the probes call in Zest is there`

### 漏接一个功能，全部测试仍然通过

- 原因：排序、侧栏的补偿和文库视图各自有测试，把它们接到 Zotero 上的那一行却没有。新的测试从功能清单开始，逐列、逐个区块检查。
- 发现：2.1.0 之后，整理检查时发现。
- 测试：`tests/every-column.test.cjs › every column puts papers without a value last, both ways, and keeps its direction`、`tests/every-section.test.cjs › in every section, content that comes late moves nothing below it, for as long as it is there`、`tests/library-views.test.cjs › a library view that loads late gets everything the first one got, its order too`

## 附：启动时停在“正在检查数据库完整性…”

**复核结论**　旧版在阅读库检查通过后仍可能锁住文库窗口。本地修复包保留了 Zotero 的完整性检查。仅在打开 Zest 阅读库时，插件会记录这次检查的进度标识，结束后交给 Zotero 恢复原界面。修复流程和其他任务的进度仍由 Zotero 管理。

### 为什么以前修过还会出现

1.0.8 修复了退出时延迟回调在关库后重新注册插件的问题，见提交 `db108f6`。这项保护仍在。本次复现的触发点在启动阶段。Zest 在 Zotero 解锁文库窗口后才打开自己的 `zest.sqlite`。如果上次写入留下非空预写日志（WAL），Zotero 会再次锁住窗口，检查阅读库。日志已显示 `[zest] Database integrity OK`，窗口却仍停在检查界面。

之前的回归覆盖了退出时的回调、正常重启和插件升级，漏掉了带非空 WAL 启动后能否操作文库。早期代码也能触发本次故障。仅凭提示无法判断某次设备故障的原因或数据库是否损坏。

### 本机对照结果

2026 年 12 月 18 日（北京时间）使用 macOS 隔离配置和合成文献复核。主库正常关闭，只给阅读库保留与数据库匹配的已提交 WAL。表中仅统计实际触发并通过原生检查的启动或启用事件。

| 测试构建           | Zotero       | 检查通过 | 仍被锁住 |
| ------------------ | ------------ | -------: | -------: |
| 1.0.8 标签源码重建 | 10.0.10      |        1 |        1 |
| 1.7.1 正式包       | 10.0.10      |        2 |        2 |
| 1.7.1 正式包       | 11.0-beta.14 |        2 |        2 |
| 本地修复包         | 10.0.10      |        3 |        0 |
| 本地修复包         | 11.0-beta.14 |        3 |        0 |

修复后，6 次检查结束均能选中文献，阅读时长均为 123 秒。正常退出后，两库 WAL 均为空，再次启动可用。健康的现行库不再重复写入版本标记。关库时由宿主优先移除空闲备份监听，启动中途退出也不会再把连接标为可用。

### 后续复核

1. 运行 [单元回归](../tests/reading-schema.test.cjs)，覆盖进度归属、检查失败、关闭时序和重复启动写入。真实损坏或修复中的界面应交给 Zotero 处理。
2. 在隔离开发配置运行 [Phase E](../scripts/phase-e-probe.js)。三个 `lifecycle.wal` 开头的断言分别验证原生检查返回成功、已提交的阅读记录可读、主窗口解锁且遮罩消失。再跑[迁移与回滚测试](../scripts/reading-schema-probe.js)。
3. 改动启动、关库或阅读存储时，用安装包复核冷启动、停用后重新启用和再次启动。核对文献可选、阅读时长不丢失也不重复、正常退出后两库 WAL 归零。只使用隔离文库，保留原生检查和恢复流程。

实现见[阅读库连接与初始化](../src/core/db.ts)和[插件生命周期](../src/hooks.ts)。
