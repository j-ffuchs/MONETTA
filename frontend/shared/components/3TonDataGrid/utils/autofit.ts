import { AUTO_FIT_PADDING, AUTO_FIT_SAMPLE_SIZE } from '../defaults'
import { clampWidth, getCellText, type ResolvedColumn } from './columns'

type TextMeasurer = (text: string, bold: boolean) => number

let cachedMeasurer: TextMeasurer | null = null

/**
 * Mede texto com OffscreenCanvas quando disponível (Chromium/Delphi e
 * navegadores modernos); caso contrário, usa estimativa por caractere.
 */
function getMeasurer(font: string): TextMeasurer {
  if (cachedMeasurer) return cachedMeasurer
  const ctx =
    typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1).getContext('2d') : null
  cachedMeasurer = ctx
    ? (text, bold) => {
        ctx.font = bold ? `600 ${font}` : font
        return ctx.measureText(text).width
      }
    : (text, bold) => text.length * (bold ? 7.6 : 7.2)
  return cachedMeasurer
}

export function computeAutoFitWidth<TRow>(
  column: ResolvedColumn<TRow>,
  rows: readonly TRow[],
  font = '13px "Inter", "Roboto", "Helvetica", "Arial", sans-serif',
): number {
  const measure = getMeasurer(font)
  // Espaço extra no cabeçalho para ícones de ordenação/filtro/menu.
  let max = measure(column.header, true) + (column.def.checkbox ? 68 : 44)
  const sample = rows.length > AUTO_FIT_SAMPLE_SIZE ? rows.slice(0, AUTO_FIT_SAMPLE_SIZE) : rows
  for (const row of sample) {
    const text = getCellText(row, column)
    const width = measure(text, false)
    if (width > max) max = width
  }
  return clampWidth(column, max + AUTO_FIT_PADDING)
}

export function computeAutoFitWidths<TRow>(
  columns: readonly ResolvedColumn<TRow>[],
  rows: readonly TRow[],
): Record<string, number> {
  const widths: Record<string, number> = {}
  for (const column of columns) widths[column.id] = computeAutoFitWidth(column, rows)
  return widths
}
