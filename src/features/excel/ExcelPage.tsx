import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Download,
  FileSpreadsheet,
  Italic,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Underline,
  Upload,
  type LucideIcon,
} from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { StatusBanner } from '@/features/dashboard/components/StatusBanner'
import { periodSpan } from '@/features/reports/calc'
import { useReport } from '@/features/reports/useReport'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatShortMonth, getTashkentDateParts, toDateKey } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import type { CellStyle, CellValue } from '@/lib/xlsx'
import { cellRef, columnName, createEvaluator, isErrorValue, type CellResult } from './formula'
import { MicrosoftExcel } from './microsoft/MicrosoftExcel'
import { buildReportSheets, fromImported, toSheetData, type Sheet } from './workbook'

interface Position {
  row: number
  col: number
}

const MIN_COLUMNS = 5
const MIN_ROWS = 20

function ToolButton({
  icon: Icon,
  label,
  active = false,
  onClick,
}: {
  icon: LucideIcon
  label: string
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      // Bosilganda jadvaldan fokus ketmasin
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'grid size-8 place-items-center rounded-lg transition-colors',
        active
          ? 'bg-brand/10 text-brand dark:bg-brand/20 dark:text-accent'
          : 'text-ink-muted hover:bg-panel-3 hover:text-ink',
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  )
}

function display(value: CellResult): string {
  if (value === null) return ''
  if (typeof value === 'number') return formatNumber(value, 2)
  return value
}

/**
 * Excel Manager: hisobotlar jadval ko'rinishida — tahrirlash, formulalar
 * (=SUM, =AVERAGE ...), .xlsx import va eksport.
 */
export function ExcelPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const todayKey = toDateKey(now)
  const span = useMemo(() => periodSpan('year', dateFromKey(todayKey)), [todayKey])
  const report = useReport(span)

  const labels = {
    daily: t('excel.sheets.daily'),
    monthly: t('excel.sheets.monthly'),
    date: t('reports.table.date'),
    month: t('excel.month'),
    vehicles: t('reports.table.vehicles'),
    income: t('reports.table.income'),
    expense: t('reports.table.expense'),
    result: t('reports.table.result'),
    total: t('reports.table.total'),
  }
  const labelKey = JSON.stringify(labels)
  const baseSheets = useMemo(
    () =>
      buildReportSheets(
        report.data,
        todayKey,
        (key) => {
          const date = dateFromKey(key)
          return `${formatShortMonth(date, language)} ${getTashkentDateParts(date).year}`
        },
        JSON.parse(labelKey) as typeof labels,
      ),
    // labels obyekti har safar yangi — matni o'zgarganda qayta quriladi
    [report.data, todayKey, language, labelKey],
  )

  // Foydalanuvchi o'zgartirmaguncha — hisobotdan qurilgan varaqlar
  const [workbook, setWorkbook] = useState<Sheet[] | null>(null)
  const sheets = workbook ?? baseSheets
  const [activeId, setActiveId] = useState('daily')
  const sheet = sheets.find((item) => item.id === activeId) ?? sheets[0]

  const [anchor, setAnchor] = useState<Position>({ row: 0, col: 0 })
  const [focus, setFocus] = useState<Position>({ row: 0, col: 0 })
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState<'import' | 'export' | null>(null)
  // Saytning o'z jadvali yoki Microsoft Excel (OneDrive, Excel Online)
  const [mode, setMode] = useState<'site' | 'microsoft'>('site')
  const [error, setError] = useState<string | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const dragging = useRef(false)
  const shellRef = useRef<HTMLElement>(null)
  // To'liq ekran: brauzer ruxsat bersa — haqiqiy (Fullscreen API), bo'lmasa — oyna bo'ylab
  const [full, setFull] = useState(false)

  useEffect(() => {
    if (!full) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) setFull(false)
    }
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !document.fullscreenElement) setFull(false)
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      window.removeEventListener('keydown', onKey)
    }
  }, [full])

  function toggleFull() {
    if (full) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
      setFull(false)
    } else {
      setFull(true)
      const node = shellRef.current
      if (node && typeof node.requestFullscreen === 'function') {
        void node.requestFullscreen().catch(() => undefined)
      }
    }
    window.requestAnimationFrame(() => gridRef.current?.focus())
  }

  const evaluate = useMemo(() => createEvaluator(sheet.cells), [sheet.cells])
  const width = Math.max(MIN_COLUMNS, ...sheet.cells.map((row) => row.length))
  const height = Math.max(MIN_ROWS, sheet.cells.length + 3)

  const top = Math.min(anchor.row, focus.row)
  const bottom = Math.max(anchor.row, focus.row)
  const left = Math.min(anchor.col, focus.col)
  const right = Math.max(anchor.col, focus.col)
  const isSelected = (row: number, col: number) =>
    row >= top && row <= bottom && col >= left && col <= right

  const rawAt = (row: number, col: number) => sheet.cells[row]?.[col] ?? ''
  const focusStyle: CellStyle = sheet.styles[`${focus.row}:${focus.col}`] ?? {}

  function updateSheet(change: (current: Sheet) => Sheet) {
    setWorkbook((previous) =>
      (previous ?? baseSheets).map((item) => (item.id === sheet.id ? change(item) : item)),
    )
  }

  function setCells(positions: Position[], value: string) {
    updateSheet((current) => {
      const cells = current.cells.map((row) => [...row])
      for (const { row, col } of positions) {
        while (cells.length <= row) cells.push([])
        const line = cells[row]
        while (line.length <= col) line.push('')
        line[col] = value
      }
      return { ...current, cells }
    })
  }

  function selection(): Position[] {
    const list: Position[] = []
    for (let row = top; row <= bottom; row += 1) {
      for (let col = left; col <= right; col += 1) list.push({ row, col })
    }
    return list
  }

  function toggleStyle(key: 'bold' | 'italic' | 'underline') {
    const next = !focusStyle[key]
    updateSheet((current) => {
      const styles = { ...current.styles }
      for (const { row, col } of selection()) {
        styles[`${row}:${col}`] = { ...styles[`${row}:${col}`], [key]: next }
      }
      return { ...current, styles }
    })
  }

  function setAlign(align: NonNullable<CellStyle['align']>) {
    updateSheet((current) => {
      const styles = { ...current.styles }
      for (const { row, col } of selection()) {
        styles[`${row}:${col}`] = { ...styles[`${row}:${col}`], align }
      }
      return { ...current, styles }
    })
  }

  function move(row: number, col: number, extend = false) {
    const next = {
      row: Math.min(Math.max(row, 0), height - 1),
      col: Math.min(Math.max(col, 0), width - 1),
    }
    setFocus(next)
    if (!extend) setAnchor(next)
    // Tanlangan katakni ko'rinadigan joyga olib kelish
    window.requestAnimationFrame(() => {
      gridRef.current
        ?.querySelector(`[data-cell="${next.row}:${next.col}"]`)
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }

  function commit(then?: Position) {
    if (draft !== null && draft !== rawAt(focus.row, focus.col)) {
      setCells([focus], draft)
    }
    setDraft(null)
    if (then) move(then.row, then.col)
    gridRef.current?.focus()
  }

  function onGridKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (draft !== null) return
    const { row, col } = focus
    const extend = event.shiftKey
    const shortcut = event.ctrlKey || event.metaKey
    switch (event.key) {
      case 'ArrowUp':
        event.preventDefault()
        return move(row - 1, col, extend)
      case 'ArrowDown':
        event.preventDefault()
        return move(row + 1, col, extend)
      case 'ArrowLeft':
        event.preventDefault()
        return move(row, col - 1, extend)
      case 'ArrowRight':
      case 'Tab':
        event.preventDefault()
        return move(
          row,
          col + (event.key === 'Tab' && extend ? -1 : 1),
          event.key === 'Tab' ? false : extend,
        )
      case 'Enter':
      case 'F2':
        event.preventDefault()
        return setDraft(rawAt(row, col))
      case 'Delete':
      case 'Backspace':
        event.preventDefault()
        return setCells(selection(), '')
    }
    if (shortcut && ['b', 'i', 'u'].includes(event.key.toLowerCase())) {
      event.preventDefault()
      toggleStyle(
        ({ b: 'bold', i: 'italic', u: 'underline' } as const)[
          event.key.toLowerCase() as 'b' | 'i' | 'u'
        ],
      )
      return
    }
    // Harf yoki raqam bosilsa — katak yangi qiymat bilan tahrirlanadi (Excel'dagidek)
    if (event.key.length === 1 && !shortcut && !event.altKey) {
      event.preventDefault()
      setAnchor(focus)
      setDraft(event.key)
    }
  }

  function onEditorKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    event.stopPropagation()
    if (event.key === 'Enter') {
      event.preventDefault()
      commit({ row: focus.row + 1, col: focus.col })
    } else if (event.key === 'Tab') {
      event.preventDefault()
      commit({ row: focus.row, col: focus.col + (event.shiftKey ? -1 : 1) })
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setDraft(null)
      gridRef.current?.focus()
    }
  }

  function onCellMouseDown(event: MouseEvent, row: number, col: number) {
    if (draft !== null) commit()
    dragging.current = true
    if (event.shiftKey) setFocus({ row, col })
    else {
      setAnchor({ row, col })
      setFocus({ row, col })
    }
  }

  function selectSheet(id: string) {
    if (draft !== null) commit()
    setActiveId(id)
    setAnchor({ row: 0, col: 0 })
    setFocus({ row: 0, col: 0 })
  }

  function addSheet() {
    const id = `sheet-${Date.now()}`
    const name = t('excel.newSheet', { number: sheets.length + 1 })
    setWorkbook((previous) => [...(previous ?? baseSheets), { id, name, cells: [], styles: {} }])
    selectSheet(id)
  }

  async function onImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy('import')
    setError(null)
    try {
      const { importXlsx } = await import('@/lib/xlsx')
      const imported = await importXlsx(file)
      if (imported.length === 0) throw new Error('empty')
      addImported(imported)
    } catch {
      setError(t('excel.importError'))
    } finally {
      setBusy(null)
    }
  }

  /** Fayldagi varaqlarni jadvalga qo'shadi va birinchisini ochadi */
  function addImported(imported: { name: string; rows: CellValue[][] }[]) {
    const stamp = Date.now()
    const added = imported.map((item, index) =>
      fromImported(`import-${stamp}-${index}`, item.name, item.rows),
    )
    setWorkbook((previous) => [...(previous ?? baseSheets), ...added])
    selectSheet(added[0].id)
  }

  async function onExport() {
    if (draft !== null) commit()
    setBusy('export')
    setError(null)
    try {
      const { exportXlsx } = await import('@/lib/xlsx')
      await exportXlsx(`zapravka_${todayKey}.xlsx`, sheets.map(toSheetData))
    } catch {
      setError(t('excel.exportError'))
    } finally {
      setBusy(null)
    }
  }

  // Holat qatori: tanlangan kataklardagi sonlar bo'yicha yig'indi, o'rtacha, soni
  const numbers: number[] = []
  for (let row = top; row <= bottom; row += 1) {
    for (let col = left; col <= right; col += 1) {
      const value = evaluate(row, col)
      if (typeof value === 'number') numbers.push(value)
    }
  }
  const sum = numbers.reduce((total, value) => total + value, 0)
  const nameBox =
    top === bottom && left === right
      ? cellRef(top, left)
      : `${cellRef(top, left)}:${cellRef(bottom, right)}`
  const editorValue = draft ?? rawAt(focus.row, focus.col)

  return (
    // To'liq ekranda animatsiya sinfi olib tashlanadi: u qoldiradigan transform
    // "fixed" jadvalni ekran o'rniga shu blok ichiga qamab qo'yadi
    <div className={cn('space-y-4 sm:space-y-5', !full && 'animate-fade-in')}>
      <PageHeader
        icon={FileSpreadsheet}
        title={t('excel.title')}
        subtitle={t('excel.subtitle')}
        actions={
          <>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => void onImport(event)}
            />
            <Button
              variant="secondary"
              onClick={() => fileRef.current?.click()}
              disabled={busy !== null}
            >
              {busy === 'import' ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="size-4" aria-hidden="true" />
              )}
              {t('excel.import')}
            </Button>
            <Button variant="success" onClick={() => void onExport()} disabled={busy !== null}>
              {busy === 'export' ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              {t('excel.export')}
            </Button>
          </>
        }
      />

      {report.data?.source === 'demo' && (
        <StatusBanner tone="demo">{t('dashboard.demoBanner')}</StatusBanner>
      )}
      {report.data?.source === 'not-connected' && (
        <StatusBanner tone="info">{t('excel.notConnected')}</StatusBanner>
      )}
      {error && <Alert tone="error">{error}</Alert>}

      <SegmentedControl
        label={t('excel.ms.mode')}
        value={mode}
        onChange={(next) => {
          if (draft !== null) commit()
          setMode(next)
        }}
        options={[
          { value: 'site', label: t('excel.ms.modeSite') },
          { value: 'microsoft', label: t('excel.ms.modeMicrosoft') },
        ]}
      />

      {mode === 'microsoft' ? (
        <MicrosoftExcel
          sheets={sheets}
          fileName={`zapravka_${todayKey}.xlsx`}
          beforeSave={() => {
            if (draft !== null) commit()
          }}
          onOpen={(imported) => {
            addImported(imported)
            setMode('site')
          }}
        />
      ) : (
        <>
          <Card
            ref={shellRef}
            aria-label={full ? t('excel.title') : undefined}
            className={cn(
              'overflow-hidden p-0 sm:p-0',
              full && 'fixed inset-0 z-[70] flex flex-col rounded-none border-0 bg-card',
            )}
          >
            {/* Asboblar paneli */}
            <div className="flex flex-wrap items-center gap-1 border-b border-glass-line px-3 py-2">
              <ToolButton
                icon={Bold}
                label={t('excel.tools.bold')}
                active={Boolean(focusStyle.bold)}
                onClick={() => toggleStyle('bold')}
              />
              <ToolButton
                icon={Italic}
                label={t('excel.tools.italic')}
                active={Boolean(focusStyle.italic)}
                onClick={() => toggleStyle('italic')}
              />
              <ToolButton
                icon={Underline}
                label={t('excel.tools.underline')}
                active={Boolean(focusStyle.underline)}
                onClick={() => toggleStyle('underline')}
              />
              <span className="mx-1.5 h-5 w-px bg-glass-line" aria-hidden="true" />
              <ToolButton
                icon={AlignLeft}
                label={t('excel.tools.left')}
                active={focusStyle.align === 'left'}
                onClick={() => setAlign('left')}
              />
              <ToolButton
                icon={AlignCenter}
                label={t('excel.tools.center')}
                active={focusStyle.align === 'center'}
                onClick={() => setAlign('center')}
              />
              <ToolButton
                icon={AlignRight}
                label={t('excel.tools.right')}
                active={focusStyle.align === 'right'}
                onClick={() => setAlign('right')}
              />
              <span className="mx-1.5 h-5 w-px bg-glass-line" aria-hidden="true" />
              <button
                type="button"
                onClick={() => {
                  setWorkbook(null)
                  setDraft(null)
                  selectSheet('daily')
                }}
                disabled={workbook === null}
                className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm text-ink-muted transition-colors hover:bg-panel-3 hover:text-ink disabled:pointer-events-none disabled:opacity-40"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                {t('excel.reset')}
              </button>
              <div className="ml-auto flex items-center gap-1">
                {report.isFetching && (
                  <LoaderCircle
                    className="mr-1 size-4 animate-spin text-ink-muted"
                    aria-label={t('common.loading')}
                  />
                )}
                {full && (
                  <ToolButton
                    icon={Download}
                    label={t('excel.export')}
                    onClick={() => void onExport()}
                  />
                )}
                <ToolButton
                  icon={full ? Minimize2 : Maximize2}
                  label={full ? t('excel.exitFullscreen') : t('excel.fullscreen')}
                  active={full}
                  onClick={toggleFull}
                />
              </div>
            </div>

            {/* Formula qatori */}
            <div className="flex items-center gap-2 border-b border-glass-line px-3 py-2">
              <span className="w-20 shrink-0 truncate rounded-lg px-2 py-1.5 text-center font-mono text-xs text-ink glass-inset">
                {nameBox}
              </span>
              <span
                className="font-serif text-sm font-semibold text-accent italic"
                aria-hidden="true"
              >
                fx
              </span>
              <input
                aria-label={t('excel.formulaBar', { cell: cellRef(focus.row, focus.col) })}
                value={editorValue}
                onFocus={() => {
                  if (draft === null) setDraft(rawAt(focus.row, focus.col))
                }}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={onEditorKeyDown}
                onBlur={() => {
                  if (draft !== null) commit()
                }}
                className="h-8 min-w-0 flex-1 rounded-lg px-2.5 font-mono text-sm text-ink glass-inset focus:ring-2 focus:ring-brand/50 focus:outline-none"
              />
            </div>

            {/* Jadval */}
            <div
              ref={gridRef}
              tabIndex={0}
              onKeyDown={onGridKeyDown}
              onMouseUp={() => {
                dragging.current = false
              }}
              onMouseLeave={() => {
                dragging.current = false
              }}
              className={cn(
                'overflow-auto focus:outline-none',
                full ? 'min-h-0 flex-1' : 'max-h-[60vh]',
              )}
            >
              <table
                role="grid"
                aria-label={sheet.name}
                className="border-separate border-spacing-0 text-sm select-none"
              >
                <thead>
                  <tr>
                    <th className="sticky top-0 left-0 z-30 w-12 min-w-12 border-r border-b border-glass-line bg-panel-2" />
                    {Array.from({ length: width }, (_, col) => (
                      <th
                        key={col}
                        scope="col"
                        className={cn(
                          'sticky top-0 z-20 h-8 border-r border-b border-glass-line bg-panel-2 text-xs font-semibold',
                          col === 0 ? 'min-w-36' : 'min-w-32',
                          col >= left && col <= right ? 'bg-brand/25 text-ink' : 'text-ink-muted',
                        )}
                      >
                        {columnName(col)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: height }, (_, row) => (
                    <tr key={row}>
                      <th
                        scope="row"
                        className={cn(
                          'sticky left-0 z-10 h-9 border-r border-b border-glass-line bg-panel-2 px-2 text-center text-xs font-medium tabular-nums',
                          row >= top && row <= bottom ? 'bg-brand/25 text-ink' : 'text-ink-muted',
                        )}
                      >
                        {row + 1}
                      </th>
                      {Array.from({ length: width }, (_, col) => {
                        const value = evaluate(row, col)
                        const style = sheet.styles[`${row}:${col}`] ?? {}
                        const selected = isSelected(row, col)
                        const focused = focus.row === row && focus.col === col
                        const editing = focused && draft !== null
                        const error = isErrorValue(value)
                        const align =
                          style.align ??
                          (typeof value === 'number' ? 'right' : error ? 'center' : 'left')
                        return (
                          <td
                            key={col}
                            role="gridcell"
                            aria-selected={selected}
                            data-cell={`${row}:${col}`}
                            onMouseDown={(event) => onCellMouseDown(event, row, col)}
                            onMouseEnter={() => {
                              if (dragging.current) setFocus({ row, col })
                            }}
                            onDoubleClick={() => setDraft(rawAt(row, col))}
                            className={cn(
                              'relative h-9 max-w-64 border-r border-b border-glass-line px-2 whitespace-nowrap',
                              row === 0 && 'bg-panel-2',
                              selected && 'bg-brand/15',
                              focused && 'outline-2 -outline-offset-2 outline-brand',
                            )}
                          >
                            {editing ? (
                              <input
                                autoFocus
                                aria-label={cellRef(row, col)}
                                value={draft}
                                onChange={(event) => setDraft(event.target.value)}
                                onKeyDown={onEditorKeyDown}
                                onBlur={() => commit()}
                                className="absolute inset-0 size-full bg-panel px-2 font-mono text-sm text-ink focus:outline-none"
                              />
                            ) : (
                              <span
                                className={cn(
                                  'block truncate tabular-nums',
                                  align === 'right' && 'text-right',
                                  align === 'center' && 'text-center',
                                  style.bold && 'font-semibold',
                                  style.italic && 'italic',
                                  style.underline && 'underline',
                                  error ? 'text-danger-ink' : 'text-ink',
                                )}
                              >
                                {display(value)}
                              </span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Varaqlar va holat qatori */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-glass-line px-2 py-1.5">
              <div
                role="tablist"
                aria-label={t('excel.sheetsLabel')}
                className="flex min-w-0 items-center gap-1 overflow-x-auto"
              >
                {sheets.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={item.id === sheet.id}
                    onClick={() => selectSheet(item.id)}
                    className={cn(
                      'shrink-0 rounded-lg px-3 py-1.5 text-sm whitespace-nowrap transition-colors',
                      item.id === sheet.id
                        ? 'bg-brand/20 font-semibold text-ink ring-1 ring-brand/40'
                        : 'text-ink-muted hover:bg-panel-3 hover:text-ink',
                    )}
                  >
                    {item.name}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label={t('excel.addSheet')}
                  title={t('excel.addSheet')}
                  onClick={addSheet}
                  className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-panel-3 hover:text-ink"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </button>
              </div>
              <p className="flex gap-4 px-2 text-xs text-ink-muted tabular-nums" aria-live="polite">
                {numbers.length > 0 && (
                  <>
                    <span>
                      {t('excel.status.sum')}:{' '}
                      <span className="font-semibold text-ink">{formatNumber(sum, 2)}</span>
                    </span>
                    {numbers.length > 1 && (
                      <span>
                        {t('excel.status.average')}:{' '}
                        <span className="font-semibold text-ink">
                          {formatNumber(sum / numbers.length, 2)}
                        </span>
                      </span>
                    )}
                    <span>
                      {t('excel.status.count')}:{' '}
                      <span className="font-semibold text-ink">{numbers.length}</span>
                    </span>
                  </>
                )}
              </p>
            </div>
          </Card>

          <p className="text-xs text-ink-faint">{t('excel.hint')}</p>
        </>
      )}
    </div>
  )
}
