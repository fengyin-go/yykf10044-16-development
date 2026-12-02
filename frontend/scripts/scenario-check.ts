// 端到端场景校验：N7 株高复测证据册的离线制作、更正、交接、正式下载与补拍待办。
// 运行方式见 scripts/run-scenario.sh：先用 esbuild 打包再在 node 里执行。
import {
  createEntry,
  exportEntries,
  listEntries,
  runAction,
} from '@/api/local-service'
import type { EntryRow } from '@/data/types'

let failures = 0
function check(label: string, cond: boolean, detail = '') {
  if (cond) {
    console.log(`ok  - ${label}`)
  } else {
    failures += 1
    console.log(`FAIL- ${label}${detail ? ` :: ${detail}` : ''}`)
  }
}

function row(key: string, id: number): EntryRow {
  const found = listEntries(key).items.find((item) => Number(item.id) === id)
  if (!found) throw new Error(`找不到 ${key}#${id}`)
  return found
}

// ---------- 1. 手机离线制作 N7 的证据册（发现 P3 拍错苗，登记更正来由） ----------
const created = createEntry('evidence', {
  复测号: 'HG-N7-01',
  苗木编号: 'N7',
  复测株高厘米: '28',
  原测量号: 'GROW-N7-01',
  更正来由: 'P3 拍错苗（实为邻行 N8），已退回补拍；补交 P4、P6 待采纳',
  已交版本: '',
  登记编号: 'EVI-N7-01',
  负责人: '带队人老陈',
  附注: '断网苗床上离线制作',
})
check('登记 N7 证据册', created.ok, created.message)
const bookletId = 2 // 种子里已有 N8 一册
check('新册初始为草稿', row('evidence', bookletId).status === '草稿')

const missing = createEntry('evidence', { 复测号: 'HG-N7-02', 苗木编号: 'N7' })
check('缺复测株高/原测量号不能登记', !missing.ok && missing.message.includes('复测株高厘米') && missing.message.includes('原测量号'), missing.message)

// ---------- 2. 另一页更正 P3 拍错了苗 ----------
const corrected = runAction('photo', 4, '撤回记录') // P3
check('P3 更正退回', corrected.ok && row('photo', 4).status === '已撤回' && row('photo', 4).abnormal === true)
check('P3 原照片保留来由', String(row('photo', 4)['附注']).includes('HG-N7-01'))

// ---------- 3. 上传两张可以用于 N7 的照片（P4 有量尺、P6 量尺压偏） ----------
const p4 = createEntry('photo', {
  拍摄日期: '2026-12-01', 拍摄对象: 'N7',
  照片描述: '株高复测 HG-N7-01 补交证据照片（量尺清晰）',
  存储位置: '手机相册/复测/HG-N7-01/P4.jpg', 登记编号: 'P4', 负责人: '拍照员小周',
  附注: '更正 P3 拍错苗，补交：有量尺',
})
const p6 = createEntry('photo', {
  拍摄日期: '2026-12-01', 拍摄对象: 'N7',
  照片描述: '株高复测 HG-N7-01 补交证据照片（量尺压偏）',
  存储位置: '手机相册/复测/HG-N7-01/P6.jpg', 登记编号: 'P6', 负责人: '拍照员小周',
  附注: '更正 P3 拍错苗，补交：量尺压偏',
})
check('补交 P4、P6', p4.ok && p6.ok)
const p4Id = 8, p6Id = 9
runAction('photo', p4Id, '提交确认')
runAction('photo', p6Id, '提交确认')
check('P4、P6 待采纳', row('photo', p4Id).status === '待确认' && row('photo', p6Id).status === '待确认')

// ---------- 4. 测量员查这一册能否先交、在等哪项更正 ----------
let booklet = row('evidence', bookletId)
check('证据照片对应齐全', booklet['证据照片'] === 'P3、P5、P4、P6', String(booklet['证据照片']))
check('已采纳只有 P5', booklet['已采纳照片'] === 'P5')
check('待采纳是 P4、P6', booklet['待采纳照片'] === 'P4、P6')
check('退回补拍是 P3', booklet['退回补拍'] === 'P3')
check('交接提示说清可先交与在等项',
  String(booklet['交接提示']).includes('可先按已获准材料（P5）交接') && String(booklet['交接提示']).includes('等待 P4、P6 的采纳结论'),
  String(booklet['交接提示']))
check('邻行 P8 不混入本册', !String(booklet['证据照片']).includes('P8'))

// ---------- 5. 离线打包并试着交一份资料（只含 P5 的有效材料） ----------
check('离线打包后待交接', runAction('evidence', bookletId, '离线打包').ok && row('evidence', bookletId).status === '待交接')
const archivedEarly = runAction('evidence', bookletId, '归档存查')
check('采纳结论未返回不能归档', !archivedEarly.ok && archivedEarly.message.includes('P4、P6'), archivedEarly.message)
check('交接接班成功', runAction('evidence', bookletId, '交接接班').ok && row('evidence', bookletId).status === '已交接')
booklet = row('evidence', bookletId)
check('已交版本定格 P5', /^V1（\d{4}-\d{2}-\d{2}）：P5$/.test(String(booklet['已交版本'])), String(booklet['已交版本']))

// ---------- 6. 在生长记录办下一次测量 ----------
const next = createEntry('growth', {
  记录日期: '2026-12-15', 株高变化: '28', 胸径变化: '1.3', 冠幅变化: '42',
  登记编号: 'GROW-N7-02', 负责人: '接班人小赵', 附注: '凭证据册 HG-N7-01 接手补测',
})
check('生长记录接手补测', next.ok, next.message)

// ---------- 7. 正式下载：只带已采纳的 P5，复测号锁定 ----------
const noFilter = () => exportEntries('evidence', {}, 'official')
let threw = ''
try { noFilter() } catch (error) { threw = error instanceof Error ? error.message : '' }
check('不按复测号筛选不能正式下载', threw.includes('一次只能带一册'), threw)

// 照片编号在导出里是带引号的单元格（"P5"），更正来由文字里的 P3/P4 不带引号，用带引号匹配区分。
const photoCell = (no: string) => `"${no}"`

const official1 = exportEntries('evidence', { 复测号: 'HG-N7-01' }, 'official')
check('正式下载文件名带复测号', official1.filename === 'evidence-HG-N7-01-official.csv', official1.filename)
check('正式下载只含 P5 照片', official1.content.includes(photoCell('P5')) && !official1.content.includes(photoCell('P4')) && !official1.content.includes(photoCell('P6')))
check('正式下载不含拍错的 P3 照片', !official1.content.includes(photoCell('P3')))
check('正式下载保留 P3 更正来由', official1.content.includes('P3 拍错苗'))
check('正式下载不混入邻行 P8/P9', !official1.content.includes(photoCell('P8')) && !official1.content.includes(photoCell('P9')))
check('正式下载带原测量号与已交版本', official1.content.includes('GROW-N7-01') && official1.content.includes('V1'))

// ---------- 8. 下载失败后重试：同一复测号，内容一致 ----------
const officialRetry = exportEntries('evidence', { 复测号: 'HG-N7-01' }, 'official')
check('重试保留本次复测号', officialRetry.filename === official1.filename && officialRetry.content === official1.content)

// ---------- 9. 现场离线包：逐张对应株高 + 补拍待办 ----------
const field = exportEntries('evidence', { 复测号: 'HG-N7-01' }, 'field')
for (const p of ['P3', 'P4', 'P5', 'P6']) {
  check(`离线包列出 ${p} 的株高对应`, field.content.includes(photoCell(p)) && field.content.includes('28') && field.content.includes('GROW-N7-01'))
}
check('离线包标注 P3 退回补拍', /"P3"[^\n]*退回补拍/.test(field.content))
check('离线包补拍待办含 P3', /# 补拍待办\nP3/.test(field.content), field.content.split('# 补拍待办')[1])
check('离线包不混入 P8', !field.content.includes(photoCell('P8')))

// ---------- 10. 两张替换证据获处理：P4 采纳、P6 退回补拍 ----------
runAction('photo', p4Id, '确认照片')
runAction('photo', p6Id, '撤回记录')
check('P4 已采纳', row('photo', p4Id).status === '已确认')
check('P6 退回列入补拍待办', row('photo', p6Id).status === '已撤回' && row('photo', p6Id).abnormal === true)
booklet = row('evidence', bookletId)
check('采纳结果同步到册', booklet['已采纳照片'] === 'P5、P4' && booklet['退回补拍'] === 'P3、P6' && booklet['待采纳照片'] === '—',
  `${booklet['已采纳照片']} / ${booklet['退回补拍']} / ${booklet['待采纳照片']}`)

// ---------- 11. 再次下载：核对已交版本、实际采纳照片和原测量号 ----------
const official2 = exportEntries('evidence', { 复测号: 'HG-N7-01' }, 'official')
check('再下载含 P4、P5 照片', official2.content.includes(photoCell('P4')) && official2.content.includes(photoCell('P5')))
check('再下载不含退回的 P3、P6 照片', !official2.content.includes(photoCell('P3')) && !official2.content.includes(photoCell('P6')))
check('再下载仍是同一复测号', official2.filename === 'evidence-HG-N7-01-official.csv')
check('已交版本仍是 V1：P5', String(row('evidence', bookletId)['已交版本']).endsWith('：P5'))
check('再下载可核对已交版本与原测量号', official2.content.includes('V1') && official2.content.includes('GROW-N7-01'))

// ---------- 12. 补拍待办清空后归档 ----------
check('采纳结论齐后可归档', runAction('evidence', bookletId, '归档存查').ok && row('evidence', bookletId).status === '已归档')

// ---------- 13. 没有任何已采纳照片时不能交接 ----------
createEntry('evidence', {
  复测号: 'HG-N7-09', 苗木编号: 'N7', 复测株高厘米: '28', 原测量号: 'GROW-N7-01',
  更正来由: '', 已交版本: '', 登记编号: 'EVI-N7-09', 负责人: '带队人老陈', 附注: '',
})
const blocked = runAction('evidence', 3, '交接接班')
check('无已采纳照片不能交接', !blocked.ok && blocked.message.includes('还没有已采纳的证据照片'), blocked.message)

console.log(failures ? `\n${failures} 项未通过` : '\n全部通过')
process.exit(failures ? 1 : 0)
