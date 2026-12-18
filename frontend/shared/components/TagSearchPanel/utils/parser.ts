import type { TagFilter, TagItem, TagOperador, TagTipoValor } from '../types'
import { searchDateKey, searchNumberLiteral } from '../../../../../shared/grid-search-values.mjs'

const OPERADORES_2: readonly TagOperador[] = ['>=', '<=', '<>']
const OPERADORES_1_CHAR = ['>', '<', '=', '-'] as const

export interface OperadorDetectado {
  operador: TagOperador
  valor: string
}

/**
 * Extrai operador do início do termo (2 chars antes de 1 char).
 * "-" é sinônimo de "<>".
 */
export function detectarOperador(termo: string): OperadorDetectado {
  const t = termo.trim()
  for (const op of OPERADORES_2) {
    if (t.startsWith(op)) {
      return { operador: op, valor: t.slice(op.length).trim() }
    }
  }
  for (const op of OPERADORES_1_CHAR) {
    if (t.startsWith(op)) {
      const operador: TagOperador = op === '-' ? '<>' : op
      return { operador, valor: t.slice(op.length).trim() }
    }
  }
  return { operador: '=', valor: t }
}

function isMesAno(valor: string): boolean {
  const m = /^(\d{1,2})\/(\d{4})$/.exec(valor)
  if (!m) return false
  const mes = Number(m[1])
  const ano = Number(m[2])
  return mes >= 1 && mes <= 12 && ano >= 1900 && ano <= 2100
}

function isAno(valor: string): boolean {
  if (!/^\d{4}$/.test(valor)) return false
  const ano = Number(valor)
  return ano >= 1900 && ano <= 2100
}

function isInteiro(valor: string): boolean {
  return /^-?\d+$/.test(valor)
}

/**
 * Classifica o valor (após operador) na ordem M → A → D → I → F → S.
 */
export function detectarTipoValor(valor: string): TagTipoValor {
  const v = valor.trim()
  if (v === '') return 'S'
  if (isMesAno(v)) return 'M'
  if (isAno(v)) return 'A'
  if (searchDateKey(v)) return 'D'
  if (isInteiro(v)) return 'I'
  if (searchNumberLiteral(v) !== null) return 'F'
  return 'S'
}

/**
 * Divide texto em termos, respeitando aspas duplas.
 */
export function dividirTermos(texto: string): string[] {
  const termos: string[] = []
  let atual = ''
  let emAspas = false

  for (let i = 0; i < texto.length; i += 1) {
    const ch = texto[i]
    if (ch === '"') {
      emAspas = !emAspas
      continue
    }
    if (ch === ' ' && !emAspas) {
      const t = atual.trim()
      if (/^(?:>=|<=|<>|[><=-])?R[$]$/i.test(t)) {
        atual = t + ' '
        continue
      }
      if (t !== '') termos.push(t)
      atual = ''
      continue
    }
    atual += ch
  }
  const ultimo = atual.trim()
  if (ultimo !== '') termos.push(ultimo)
  return termos
}

const formatDateBr = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' })

/**
 * Atalhos HOJE / ONTEM → DD/MM/YYYY. Demais termos inalterados.
 */
export function expandirAtalhoData(termo: string, agora = new Date()): string {
  const upper = termo.trim().toUpperCase()
  if (upper === 'HOJE') return formatDateBr.format(agora)
  if (upper === 'ONTEM') return formatDateBr.format(new Date(agora.getTime() - 24 * 60 * 60 * 1000))
  return termo.trim()
}

export function termoParaTagParts(termoBruto: string, agora = new Date()): {
  label: string
  valor: string
  tipo: TagTipoValor
  operador: TagOperador
} {
  const expandido = expandirAtalhoData(termoBruto, agora)
  if (expandido === '*') {
    return { label: '*', valor: '*', tipo: '*', operador: '=' }
  }
  const { operador, valor } = detectarOperador(expandido)
  const detectado = detectarTipoValor(valor)
  const tipo = detectado === 'A' && ['>', '<', '>=', '<='].includes(operador) ? 'I' : detectado
  return {
    label: expandido,
    valor,
    tipo,
    operador,
  }
}

let tagIdSeq = 0
export function criarTagId(): string {
  tagIdSeq += 1
  return `tag-${tagIdSeq}-${Date.now()}`
}

/** Gera cor pastel estável a partir do label. */
export function corPastelParaLabel(label: string): string {
  let hash = 0
  for (let i = 0; i < label.length; i += 1) {
    hash = (hash * 31 + label.charCodeAt(i)) >>> 0
  }
  const hue = hash % 360
  return `hsl(${hue} 55% 82%)`
}

/**
 * Processa texto digitado → tags novas (sem duplicar labels existentes).
 */
function tagsDosTermos(
  termos: readonly string[],
  tagsExistentes: readonly TagItem[],
  agora: Date,
): TagItem[] {
  const existentes = new Set(
    tagsExistentes.map((t) => t.label.toUpperCase()),
  )
  const novas: TagItem[] = []

  for (const termo of termos) {
    if (termo === '') continue
    const parts = termoParaTagParts(termo, agora)
    const key = parts.label.toUpperCase()
    if (existentes.has(key)) continue
    existentes.add(key)
    novas.push({
      id: criarTagId(),
      label: parts.label,
      valor: parts.valor,
      tipo: parts.tipo,
      operador: parts.operador,
      ativo: true,
      color: corPastelParaLabel(parts.label),
    })
  }
  return novas
}

export function processarTextoParaTags(
  texto: string,
  tagsExistentes: readonly TagItem[],
  agora = new Date(),
): TagItem[] {
  return tagsDosTermos(dividirTermos(texto), tagsExistentes, agora)
}

/** Cria uma única tag por entrada, preservando os espaços dentro da expressão. */
export function processarExpressaoParaTags(
  texto: string,
  tagsExistentes: readonly TagItem[],
  agora = new Date(),
): TagItem[] {
  const entrada = texto.trim()
  const aspasExternas = /^((?:>=|<=|<>|[><=-])?)\s*"([^"]*)"$/.exec(entrada)
  const termo = aspasExternas ? aspasExternas[1] + aspasExternas[2].trim() : entrada
  return tagsDosTermos([termo], tagsExistentes, agora)
}

/** Lista de filtros apenas com tags ativas. */
export function getListaTags(tags: readonly TagItem[]): TagFilter[] {
  return tags
    .filter((t) => t.ativo)
    .map((t) => ({
      valor: t.valor,
      tipo: t.tipo,
      operador: t.operador,
      ...(t.columnId ? { columnId: t.columnId } : {}),
    }))
}

export function tagsFromInitialLabels(
  labels: readonly string[],
  agora = new Date(),
): TagItem[] {
  const result: TagItem[] = []
  const seen = new Set<string>()
  for (const label of labels) {
    const parts = termoParaTagParts(label, agora)
    const key = parts.label.toUpperCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push({
      id: criarTagId(),
      label: parts.label,
      valor: parts.valor,
      tipo: parts.tipo,
      operador: parts.operador,
      ativo: true,
      color: corPastelParaLabel(parts.label),
    })
  }
  return result
}
