import { type TagFilter, type TagOperador, type TagTipoValor } from '../types'

const TIPOS: readonly TagTipoValor[] = ['M', 'A', 'D', 'I', 'F', 'S', '*']
const OPS: readonly TagOperador[] = ['=', '>', '<', '>=', '<=', '<>']

const MAX_TAGS = 40
const MAX_VALOR_LEN = 100

function isTagFilter(value: unknown): value is TagFilter {
  if (value === null || typeof value !== 'object') return false
  const o = value as Record<string, unknown>
  return (
    typeof o.valor === 'string' &&
    o.valor.length <= MAX_VALOR_LEN &&
    TIPOS.includes(o.tipo as TagTipoValor) &&
    OPS.includes(o.operador as TagOperador)
  )
}

/** Serializa filtros ativos para query string `tags`. */
export function tagsToQueryParam(filters: readonly TagFilter[]): string | undefined {
  const ativos = filters.filter((f) => !(f.tipo === '*' && f.valor === '*'))
  if (ativos.length === 0) return undefined
  return JSON.stringify(
    ativos.slice(0, MAX_TAGS).map(({ valor, tipo, operador }) => ({ valor, tipo, operador })),
  )
}

/** Parse seguro de `tags` vindo da URL/query. */
export function parseTagsQueryParam(raw: string | null | undefined): TagFilter[] {
  if (raw == null || raw.trim() === '' || raw === '-') return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isTagFilter).slice(0, MAX_TAGS)
  } catch {
    return []
  }
}

/** Indica se a lista significa “sem filtro de tags” (vazio ou só *). */
export function isTagFilterClear(filters: readonly TagFilter[]): boolean {
  if (filters.length === 0) return true
  return filters.every((f) => f.tipo === '*' && f.valor === '*')
}
