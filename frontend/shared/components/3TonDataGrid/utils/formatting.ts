import { NULL_DISPLAY } from '../defaults'
import { type GridEnumOption, type GridValueType } from '../types'

import { searchNumberLiteral } from '../../../../../shared/grid-search-values.mjs'

const LOCALE = 'pt-BR'

const integerFormatter = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 })
const currencyFormatter = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'BRL',
})
const decimalFormatters = new Map<number, Intl.NumberFormat>()

function decimalFormatter(decimals: number): Intl.NumberFormat {
  let formatter = decimalFormatters.get(decimals)
  if (!formatter) {
    formatter = new Intl.NumberFormat(LOCALE, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
    decimalFormatters.set(decimals, formatter)
  }
  return formatter
}

export function isEmptyValue(value: unknown): boolean {
  return value === null || value === undefined || value === ''
}

export function isValueType(valueType: GridValueType): boolean {
  return valueType === 'currency' || valueType === 'decimal'
}

export function isNegativeValue(value: unknown, valueType: GridValueType): boolean {
  if (!isValueType(valueType)) return false
  if (typeof value === 'string') {
    const normalized = searchNumberLiteral(value)
    return normalized !== null && normalized.startsWith('-') && /[1-9]/.test(normalized)
  }
  return (toNumber(value) ?? 0) < 0
}

export function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'bigint') return Number(value)
  if (typeof value === 'string' && value.trim() !== '') return parseNumberPtBR(value)
  return null
}

const ISO_LOCAL = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/

/** Converte Date, timestamp ou string ISO em Date. Strings sem fuso são locais. */
export function toDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'number') return new Date(value)
  if (typeof value !== 'string' || value.trim() === '') return null
  const trimmed = value.trim()
  const local = /^\d{4}-\d{2}$/.test(trimmed) ? trimmed + '-01' : trimmed
  const match = ISO_LOCAL.exec(local)
  if (match) {
    const [, y, m, d, hh = '0', mm = '0', ss = '0'] = match
    return new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss),
    )
  }
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Chave comparável: `YYYY-MM-DD` ou `YYYY-MM-DDTHH:mm`, em horário local. */
export function toDateKey(value: unknown, withTime: boolean): string | null {
  const date = toDate(value)
  if (!date) return null
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  return withTime ? `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}` : day
}

export function formatDatePtBR(date: Date, withTime: boolean): string {
  const day = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`
  return withTime ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}` : day
}

export interface FormatOptions {
  decimals?: number
  enumOptions?: readonly GridEnumOption[]
}

/** Texto formatado em pt-BR. Valores nulos viram `—`. */
export function formatValueText(
  value: unknown,
  valueType: GridValueType,
  options: FormatOptions = {},
): string {
  if (isEmptyValue(value)) return NULL_DISPLAY
  switch (valueType) {
    case 'integer': {
      const n = toNumber(value)
      return n === null ? String(value) : integerFormatter.format(n)
    }
    case 'decimal': {
      const n = toNumber(value)
      return n === null ? String(value) : decimalFormatter(options.decimals ?? 2).format(n)
    }
    case 'currency': {
      const n = toNumber(value)
      return n === null ? String(value) : currencyFormatter.format(n)
    }
    case 'date':
    case 'datetime': {
      const d = toDate(value)
      return d ? formatDatePtBR(d, valueType === 'datetime') : String(value)
    }
    case 'boolean':
      return value === true || value === 'S' || value === 1 ? 'Sim' : 'Não'
    case 'enum': {
      const option = options.enumOptions?.find((o) => String(o.value) === String(value))
      return option ? option.label : stringify(value)
    }
    default:
      return stringify(value)
  }
}

function stringify(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value)
  }
  if (value instanceof Date) return formatDatePtBR(value, true)
  return JSON.stringify(value)
}

/**
 * Número em pt-BR (`1.234,56`) ou notação simples (`1234.56`).
 * Retorna `null` quando o texto não é numérico.
 */
export function parseNumberPtBR(text: string): number | null {
  const normalized = searchNumberLiteral(text)
  if (normalized === null) return null
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

const DATE_PT = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/

/** `dd/mm/aaaa [hh:mm]` ou ISO → chave ISO local. `null` se inválida. */
export function parseDatePtBR(text: string, withTime: boolean): string | null {
  const raw = text.trim()
  if (raw === '') return null
  const pt = DATE_PT.exec(raw)
  let date: Date | null = null
  if (pt) {
    const [, d, m, y, hh = '0', mm = '0'] = pt
    const year = y.length === 2 ? 2000 + Number(y) : Number(y)
    date = new Date(year, Number(m) - 1, Number(d), Number(hh), Number(mm))
    if (date.getDate() !== Number(d) || date.getMonth() !== Number(m) - 1) return null
  } else if (ISO_LOCAL.test(raw)) {
    date = toDate(raw)
  }
  return date ? toDateKey(date, withTime) : null
}

/** Número para exportação compatível com Excel pt-BR (vírgula decimal, sem milhar). */
export function formatNumberForExport(value: number): string {
  return String(value).replace('.', ',')
}
