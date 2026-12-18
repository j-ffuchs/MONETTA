import { useCallback, useEffect, useRef, useState, type Dispatch } from 'react'
import { DEFAULT_AUTO_SAVE_DELAY_MS } from '../defaults'
import { serializePreferenceKey } from '../persistence/localStorageGridPreferences'
import { type GridPreferenceKey, type GridPreferencesConfig, type GridSavedState } from '../types'
import { type ResolvedColumn } from '../utils/columns'
import { mergeSavedState, parseSavedState, type GridViewAction, type GridViewState, type MergeOptions } from '../utils/grid-state'

export type GridPreferencesStatus = 'disabled' | 'loading' | 'ready' | 'error'
export type GridSaveStatus = 'idle' | 'saving' | 'saved' | 'error'

interface UseGridPreferencesArgs<TRow> {
  config: GridPreferencesConfig | undefined
  gridId: string
  defaults: GridViewState
  view: GridViewState
  controlledPreferenceContext?: Readonly<Record<string, string>>
  dispatch: Dispatch<GridViewAction>
  columnsById: ReadonlyMap<string, ResolvedColumn<TRow>>
  mergeOptions: MergeOptions
  serialize: (view: GridViewState) => GridSavedState
  onRestored?: (view: GridViewState) => void
}

interface Session {
  key: string
  settled: () => Promise<void>
  active: boolean
  ready: boolean
  blocked: boolean
  baseline: string | null
  scheduled: string | null
  lastView: GridViewState
  serialize: (view: GridViewState) => GridSavedState
  save: (view: GridViewState, force?: boolean) => void
  clear: () => Promise<boolean>
}

// Funções evitam assumir que flags permanecem iguais após um await.
const sessionActive = (s: Session) => s.active
const sessionBlocked = (s: Session) => s.blocked

function reportError(config: GridPreferencesConfig, error: unknown) {
  if (config.onError) config.onError(error)
  else console.warn('[3TonDataGrid] preferências:', error)
}

/** Cada identidade tem sua fila; falhas remotas bloqueiam escritas até recarregar. */
export function useGridPreferences<TRow>(args: UseGridPreferencesArgs<TRow>) {
  const { config, gridId, view } = args
  const keyString = config ? serializePreferenceKey({ ...config.key, gridId }) : null
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [failedKey, setFailedKey] = useState<string | null>(null)
  const [restoredKey, setRestoredKey] = useState<string | null>(null)
  const [saveStatus, setSaveStatus] = useState<GridSaveStatus>('idle')
  const latest = useRef(args)
  const session = useRef<Session | null>(null)
  useEffect(() => { latest.current = args })
  useEffect(() => {
    // Atualiza o serializador (ex.: auto-fit) sem reiniciar a sessão remota.
    if (session.current) session.current.serialize = args.serialize
  }, [args.serialize])

  const repository = config?.repository
  const reloadToken = config?.reloadToken
  useEffect(() => {
    const a = latest.current
    const cfg = a.config
    if (!keyString || !cfg) return
    const key: GridPreferenceKey = { ...cfg.key, gridId: a.gridId }
    const previous = session.current
    let queue = previous?.key === keyString ? previous.settled() : Promise.resolve()
    const s: Session = {
      key: keyString, settled: () => queue,
      active: true, ready: false, blocked: false, baseline: null, scheduled: null,
      lastView: a.view, serialize: a.serialize,
      save(state, force = false) {
        if (!s.ready || s.blocked) return
        const snapshot = JSON.stringify(state)
        if (!force && (snapshot === s.scheduled || (snapshot === s.baseline && (s.scheduled === null || s.scheduled === s.baseline)))) return
        const payload = s.serialize(state)
        s.scheduled = snapshot
        if (s.active) setSaveStatus('saving')
        queue = queue.then(async () => {
          if (s.blocked) return
          await cfg.repository.save(key, payload)
          s.baseline = snapshot
          if (s.active && s.scheduled === snapshot) setSaveStatus('saved')
        }).catch((error: unknown) => {
          s.blocked = true
          if (s.active) { setSaveStatus('error'); setFailedKey(keyString); reportError(cfg, error) }
        })
      },
      async clear() {
        if (!s.ready || sessionBlocked(s)) return false
        s.ready = false
        await queue
        if (sessionBlocked(s) || !sessionActive(s)) return false
        try {
          await cfg.repository.remove(key)
          if (!sessionActive(s)) return false
          const current = latest.current
          s.baseline = JSON.stringify(current.defaults)
          s.scheduled = null
          s.lastView = current.defaults
          current.dispatch({ type: 'restore', state: current.defaults })
          current.onRestored?.(current.defaults)
          setRestoredKey(null)
          setSaveStatus('idle')
          s.ready = true
          return true
        } catch (error) {
          s.blocked = true
          if (sessionActive(s)) { setSaveStatus('error'); setFailedKey(keyString); reportError(cfg, error) }
          return false
        }
      },
    }
    session.current = s
    setLoadedKey(null)
    setFailedKey(null)
    setRestoredKey(null)
    setSaveStatus('idle')
    queue.then(() => s.active ? cfg.repository.load(key) : undefined).then(async (raw) => {
      if (!s.active) return
      const current = latest.current
      let restored = current.defaults
      if (raw == null && current.controlledPreferenceContext !== undefined) {
        // O seed legítimo da tela não é uma edição do usuário nem deve criar
        // um documento antes de a primeira consulta concluir sua migração.
        restored = { ...restored, preferenceContext: { ...current.controlledPreferenceContext } }
      }
      if (raw != null) {
        const parsed = parseSavedState(raw, cfg.schemaVersion, cfg.migrations)
        if (parsed.ok) {
          restored = mergeSavedState(parsed.state, current.defaults, current.columnsById, current.mergeOptions)
          setRestoredKey(keyString)
        } else {
          const error = new Error('Layout salvo não pode ser carregado: ' + parsed.reason)
          if (cfg.repository.preserveInvalid) throw error
          reportError(cfg, error)
          await cfg.repository.remove(key)
          if (!sessionActive(s)) return
        }
      }
      s.serialize = current.serialize
      s.baseline = JSON.stringify(restored)
      s.lastView = restored
      current.dispatch({ type: 'restore', state: restored })
      if (raw != null) current.onRestored?.(restored)
      s.ready = true
      setLoadedKey(keyString)
    }).catch((error: unknown) => {
      if (!s.active) return
      s.blocked = true
      setFailedKey(keyString)
      setSaveStatus('error')
      reportError(cfg, error)
    })
    return () => {
      if ((cfg.autoSave ?? true) && s.ready && !s.blocked) s.save(s.lastView)
      s.active = false
    }
  }, [keyString, repository, reloadToken])

  const status: GridPreferencesStatus = !keyString ? 'disabled'
    : failedKey === keyString ? 'error' : loadedKey === keyString ? 'ready' : 'loading'
  const autoSave = config?.autoSave ?? true
  const delay = config?.autoSaveDelayMs ?? DEFAULT_AUTO_SAVE_DELAY_MS
  useEffect(() => {
    const s = session.current
    if (status !== 'ready' || !s || !s.ready) return
    s.lastView = view
    if (!autoSave || s.blocked) return
    const timer = setTimeout(() => { s.save(view) }, delay)
    return () => { clearTimeout(timer) }
  }, [view, status, autoSave, delay])

  const saveNow = useCallback(() => { session.current?.save(latest.current.view, true) }, [])
  const clearPreferences = useCallback(async () => session.current ? session.current.clear() : false, [])
  return { status, restored: keyString !== null && restoredKey === keyString, saveStatus, autoSave, saveNow, clearPreferences }
}
