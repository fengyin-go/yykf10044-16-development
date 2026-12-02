import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

export const MODULE = 'evidence'
export const ENTITY = '证据册'
export const NAME = '株高证据册'
export const OPERATION_TERM = '交接接班'
export const FIELDS = ['复测号', '苗木编号', '复测株高厘米', '原测量号', '更正来由', '已交版本', '登记编号', '负责人', '附注']
export const DERIVED_FIELDS = ['证据照片', '已采纳照片', '待采纳照片', '退回补拍', '交接提示']
export const REQUIRED_FIELDS = ['复测号', '苗木编号', '复测株高厘米', '原测量号']
export const STATUS_ORDER = ['草稿', '待交接', '已交接', '已归档']
export const ACTION_RULES: Record<string, string> = { 离线打包: '待交接', 交接接班: '已交接', 归档存查: '已归档' }

// 现场拍照模块的状态在证据册里的叫法：已确认=已采纳，待确认/草稿=待采纳，已撤回或异常=退回补拍。
const PHOTO_STATUS_LABEL: Record<string, string> = {
  草稿: '待采纳',
  待确认: '待采纳',
  已确认: '已采纳',
  已撤回: '退回补拍',
}

function text(row: EntryRow, field: string): string {
  return String(row[field] ?? '').trim()
}

function photoNo(photo: EntryRow): string {
  return text(photo, '登记编号') || `#${photo.id}`
}

function joinNumbers(photos: EntryRow[]): string {
  return photos.map(photoNo).join('、')
}

// 只认「拍摄对象就是本册苗木、且描述或附注里带着本次复测号」的照片，
// 复测号对得上但挂在别的苗木名下的照片一律不算，避免混入其他苗木的图片。
export function linkedPhotos(booklet: EntryRow): EntryRow[] {
  const remeasure = text(booklet, '复测号')
  const seedling = text(booklet, '苗木编号')
  if (!remeasure || !seedling) return []
  return listRows('photo').filter((photo) => {
    if (text(photo, '拍摄对象') !== seedling) return false
    return text(photo, '照片描述').includes(remeasure) || text(photo, '附注').includes(remeasure)
  })
}

function adoptedPhotos(booklet: EntryRow): EntryRow[] {
  return linkedPhotos(booklet).filter((photo) => photo.status === '已确认')
}

function pendingPhotos(booklet: EntryRow): EntryRow[] {
  return linkedPhotos(booklet).filter((photo) => photo.status === '草稿' || photo.status === '待确认')
}

function rejectedPhotos(booklet: EntryRow): EntryRow[] {
  return linkedPhotos(booklet).filter((photo) => photo.status === '已撤回' || photo.abnormal)
}

function handoverHint(booklet: EntryRow): string {
  const adopted = adoptedPhotos(booklet)
  const pending = pendingPhotos(booklet)
  const rejected = rejectedPhotos(booklet)
  const parts: string[] = []
  parts.push(
    adopted.length
      ? `可先按已获准材料（${joinNumbers(adopted)}）交接`
      : '暂无已获准材料，不能交接',
  )
  if (pending.length) parts.push(`等待 ${joinNumbers(pending)} 的采纳结论`)
  if (rejected.length) parts.push(`${joinNumbers(rejected)} 已退回，列入补拍待办`)
  return parts.join('；')
}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

// 列表里实时带出每册的证据对应关系与交接提示，测量员一眼看清能否先交、在等哪项更正。
export function decorateRows(rows: EntryRow[]): EntryRow[] {
  return rows.map((row) => ({
    ...row,
    证据照片: joinNumbers(linkedPhotos(row)) || '—',
    已采纳照片: joinNumbers(adoptedPhotos(row)) || '—',
    待采纳照片: joinNumbers(pendingPhotos(row)) || '—',
    退回补拍: joinNumbers(rejectedPhotos(row)) || '—',
    交接提示: handoverHint(row),
  }))
}

export function actionGuard(row: EntryRow, action: string): string | null {
  if (action === '交接接班') {
    const adopted = adoptedPhotos(row)
    if (!adopted.length) {
      const pending = pendingPhotos(row)
      return pending.length
        ? `还没有已采纳的证据照片，正在等待 ${joinNumbers(pending)} 的采纳结论，不能交接`
        : '还没有已采纳的证据照片，不能交接'
    }
  }
  if (action === '归档存查') {
    const pending = pendingPhotos(row)
    if (pending.length) {
      return `${joinNumbers(pending)} 的采纳结论还没返回，不能归档`
    }
  }
  return null
}

// 交接时把当刻已获准的材料定格成「已交版本」，之后补证采纳再下载也能对照已交版本。
export function onAction(row: EntryRow, action: string): Record<string, string> | null {
  if (action !== '交接接班') return null
  const today = new Date().toISOString().slice(0, 10)
  const previous = text(row, '已交版本')
  const count = previous ? previous.split(/[；;]/).filter(Boolean).length : 0
  const version = `V${count + 1}（${today}）：${joinNumbers(adoptedPhotos(row))}`
  return { 已交版本: previous ? `${previous}；${version}` : version }
}

function csvCell(value: unknown): string {
  let cell = value === null || value === undefined ? '' : String(value)
  if (/^[=+@-]/.test(cell)) cell = `'${cell}`
  return `"${cell.replace(/"/g, '""')}"`
}

function csvLine(cells: unknown[]): string {
  return cells.map(csvCell).join(',')
}

function bookletHead(booklet: EntryRow): string[] {
  return [
    csvLine(['复测号', '苗木编号', '复测株高厘米', '原测量号', '更正来由', '已交版本', '登记编号', '负责人']),
    csvLine(FIELDS.slice(0, 8).map((field) => booklet[field] ?? '')),
  ]
}

// 每张照片对应哪一笔株高：苗木、复测号、株高读数、原测量号逐张写清。
function photoLine(booklet: EntryRow, photo: EntryRow, statusLabel: string): string {
  return csvLine([
    photoNo(photo),
    text(photo, '拍摄日期'),
    text(booklet, '苗木编号'),
    text(booklet, '复测号'),
    text(booklet, '复测株高厘米'),
    text(booklet, '原测量号'),
    statusLabel,
    text(photo, '照片描述'),
    text(photo, '附注'),
  ])
}

const PHOTO_HEADER = csvLine([
  '照片编号',
  '拍摄日期',
  '对应苗木',
  '对应复测号',
  '对应株高厘米',
  '原测量号',
  '当前状态',
  '照片描述',
  '来由说明',
])

function singleRemeasure(booklets: EntryRow[]): string {
  const remeasures = [...new Set(booklets.map((row) => text(row, '复测号')).filter(Boolean))]
  if (remeasures.length !== 1) {
    throw new Error(
      `正式下载一次只能带一册：当前筛选命中 ${remeasures.length || 0} 个复测号。` +
        '请先按本次复测号筛选再重试，重试沿用同一复测号，避免混入其他苗木的图片',
    )
  }
  return remeasures[0]
}

// 正式下载：只带此次株高复测已经采用的证据，文件名和内容都锁定本次复测号。
function officialExport(booklets: EntryRow[]): { filename: string; content: string } {
  const remeasure = singleRemeasure(booklets)
  const booklet = booklets.find((row) => text(row, '复测号') === remeasure) as EntryRow
  const adopted = adoptedPhotos(booklet)
  if (!adopted.length) {
    throw new Error(`复测号 ${remeasure} 还没有已采纳的证据照片，正式下载未生成`)
  }
  const lines = [
    '# 株高证据册（正式下载·仅本次复测已采纳证据）',
    ...bookletHead(booklet),
    `# 已采纳证据照片（${adopted.length} 张）`,
    PHOTO_HEADER,
    ...adopted.map((photo) => photoLine(booklet, photo, '已采纳')),
  ]
  return { filename: `evidence-${remeasure}-official.csv`, content: '\uFEFF' + lines.join('\n') }
}

// 现场离线包：断网也能导出，全部关联照片逐张对应株高，并列出补拍待办，交给接班人。
function fieldExport(booklets: EntryRow[]): { filename: string; content: string } {
  if (!booklets.length) {
    throw new Error('当前筛选下没有可打包的证据册')
  }
  const lines: string[] = []
  for (const booklet of booklets) {
    const linked = linkedPhotos(booklet)
    const rejected = rejectedPhotos(booklet)
    lines.push(
      '# 株高证据册（现场离线包）',
      ...bookletHead(booklet),
      '# 照片-株高对应清单（每张照片对应哪一笔株高）',
      PHOTO_HEADER,
      ...linked.map((photo) =>
        photoLine(booklet, photo, PHOTO_STATUS_LABEL[String(photo.status)] ?? String(photo.status)),
      ),
      '# 补拍待办',
      rejected.length ? joinNumbers(rejected) : '无',
      '',
    )
  }
  const remeasure = booklets.length === 1 ? text(booklets[0], '复测号') : 'all'
  return { filename: `evidence-${remeasure || 'all'}-field.csv`, content: '\uFEFF' + lines.join('\n') }
}

export function buildExport(
  rows: EntryRow[],
  _filters: Record<string, string>,
  mode: string,
): { filename: string; content: string } {
  if (mode === 'official') return officialExport(rows)
  if (mode === 'field') return fieldExport(rows)
  throw new Error(`株高证据册没有登记「${mode}」这种导出方式`)
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
