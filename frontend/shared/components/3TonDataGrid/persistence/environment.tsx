import React from 'react'
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { type GridColumnDef, type GridPreferencesConfig, type GridPreferencesRepository } from '../types'

export interface GridPreferencesEnvironment {
  screen: string
  userId: string
  createRepository: (columns: ReadonlyMap<string, string>) => GridPreferencesRepository
}

const Context = createContext<GridPreferencesEnvironment | null>(null)

/** Injeção pela aplicação: shared não conhece HTTP nem autenticação. */
export function GridPreferencesEnvironmentProvider({ value, children }: { value: GridPreferencesEnvironment | null; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useResolvedGridPreferences<TRow extends object>(args: {
  gridId: string
  columns: readonly GridColumnDef<TRow>[]
  groupingColumns?: readonly GridColumnDef<TRow>[]
  preferences?: GridPreferencesConfig
  persistPreferences?: boolean
}) {
  const environment = useContext(Context)
  const [failure, setFailure] = useState<{ repository: GridPreferencesRepository; error: unknown } | null>(null)
  const [reload, setReload] = useState(0)
  // Inline arrays de colunas não devem provocar novos loads em cada render.
  const columnKeys = JSON.stringify([...args.columns, ...(args.groupingColumns ?? [])].map((c) => [c.id, c.preferenceKey ?? c.id]))
  const automatic = useMemo<GridPreferencesConfig | undefined>(() => {
    if (!environment || args.preferences || args.persistPreferences === false) return undefined
    const entries: unknown = JSON.parse(columnKeys)
    const keys = new Map<string, string>()
    if (Array.isArray(entries)) for (const entry of entries) {
      if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string') keys.set(entry[0], entry[1])
    }
    return {
      key: { screen: environment.screen, userId: environment.userId },
      repository: environment.createRepository(keys),
      schemaVersion: 1, autoSave: true, autoSaveDelayMs: 0, persistFilters: false,
    }
  }, [environment, args.preferences, args.persistPreferences, columnKeys])
  const base = args.persistPreferences === false ? undefined : args.preferences ?? automatic
  const config: GridPreferencesConfig | undefined = base ? {
    ...base, reloadToken: (base.reloadToken ?? 0) + reload,
    onError(error) { setFailure({ repository: base.repository, error }); base.onError?.(error) },
  } : undefined
  const error = base && failure?.repository === base.repository ? failure.error : null
  return { config, error, retry: () => { setFailure(null); setReload((value) => value + 1) } }
}

/** ID opaco e estável para componentes/metadados dinâmicos; não depende de posição. */
export function stablePreferenceId(value: string): string {
  let a = 2166136261
  let b = 2246822507
  for (let i = 0; i < value.length; i++) {
    a = Math.imul(a ^ value.charCodeAt(i), 16777619)
    b = Math.imul(b ^ value.charCodeAt(i), 3266489909)
  }
  return `p_${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}`
}
