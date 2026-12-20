import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChatImageGeneration, ChatImageRegenerateOptions, TurnEntry } from '../../../shared'
import { ApiError, type ApiService, type ChatImageBasePath } from '../../../infrastructure/api'
import { isPageVisible, usePageVisible } from '@/app/hooks/usePageFocus'
import { imageKeyEndpoint, providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import { sameScene } from '../utils/manualScene'
import { generateUUID, makeRequestId } from '@/utils/uuid'
import {
  applyFrame as applyFrameToMap,
  applyJobResult,
  clearStartFailure,
  EMPTY_CHAT_IMAGES,
  hydratedGenerationsFromTurns,
  isTerminalImageStatus,
  LOCAL_JOB_PREFIX,
  RECEIPT_JOB_PREFIX,
  markScheduled as markScheduledInMap,
  markStartFailure,
  mergeHydrated,
  nonTerminalJobIds,
  parseGenerations,
  putGeneration,
  removeGeneration,
  scheduledWithoutJob,
  unavailableImageMessageIds,
  type ChatImageFrame,
  type ChatImageMap,
  type ChatImageStartFailure,
  type ChatMessageImages,
} from '../utils/chatImageStore'

/** Poll delays per job: 2 s, then 4 s, then every 10 s. */
export const IMAGE_POLL_BACKOFF_MS = [2_000, 4_000, 10_000] as const
/** A scheduled image with no frame yet is looked up after this long. */
export const IMAGE_START_CHECK_MS = 10_000
/** After this long without a job, the turn offers Retry. */
export const IMAGE_START_STALL_MS = 30_000
/** A message whose images a history read could not include is read again through its own list at most this often. */
export const IMAGE_RECOVERY_INTERVAL_MS = 10_000

/** What one turn renders: its generations, the one on screen, and whether one is starting. */
export interface ChatTurnImagesView {
  messageId: number
  generations: readonly ChatImageGeneration[]
  /** The generation on screen: the player's pick, or the newest one. */
  selectedJobId: string | null
  scheduled: boolean
  /** Scheduled long ago and still no job: the image did not start. */
  stalled: boolean
  startFailure?: ChatImageStartFailure
}

export type { ChatImageRegenerateOptions } from '../../../shared'

export type ChatImageRegenerateOutcome = 'started' | 'failed' | 'skipped'

export interface UseChatImagesOptions {
  api: Pick<ApiService, 'getCreditReceipt' | 'getImageJob' | 'generateChatMessageImage' | 'listChatMessageImages'>
  basePath: string
  sessionId: number
  workspaceId?: string
  /** The session's workspace is the committed one; polls pause otherwise. */
  active: boolean
  /** Scene images are shown for this chat. */
  enabled?: boolean
}

export interface ChatImagesApi {
  /** Per assistant message; an unchanged message keeps its view object. */
  views: ReadonlyMap<number, ChatTurnImagesView>
  applyFrame: (frame: ChatImageFrame) => void
  markScheduled: (assistantMessageId: number, scheduled: boolean) => void
  /** Adopts the `imageGenerations` each server projection put on its turns. */
  adoptHydrated: (turns: readonly TurnEntry[]) => void
  recover: (assistantMessageId: number) => Promise<ChatImageRegenerateOutcome>
  regenerate: (assistantMessageId: number, options?: ChatImageRegenerateOptions) => Promise<ChatImageRegenerateOutcome>
  select: (assistantMessageId: number, jobId: string) => void
}

interface ImagesState {
  map: ChatImageMap
  /** Explicit picks only; a message without one shows its newest generation. */
  selection: ReadonlyMap<number, string>
  stalled: ReadonlySet<number>
  views: ReadonlyMap<number, ChatTurnImagesView>
}

interface PollState {
  attempts: number
  nextAt: number
  inFlight: boolean
}

const INITIAL_STATE: ImagesState = { map: EMPTY_CHAT_IMAGES, selection: new Map(), stalled: new Set(), views: new Map() }

/** Authoritative recovery requires the receipt and access to this exact
 * message. Another tab may submit a different job on the same turn. */
async function receiptedGeneration(client: UseChatImagesOptions['api'], path: ChatImageBasePath, session: number,
                                   messageId: number, key: string, current: () => boolean) {
  const receipt = await client.getCreditReceipt(key)
  if (!current() || receipt.request_id !== key || receipt.operation !== 'image_generation' || !receipt.job_id || receipt.erased) return
  const rows = parseGenerations(await client.listChatMessageImages(path, session, messageId), messageId)
  return rows?.find(job => job.job_id === receipt.job_id && job.assistant_message_id === messageId)
}

/**
 * Owns the chat's scene images: the per-message map, which image each turn
 * shows, polling of every unfinished job, and the "starting" watchdog.
 *
 * Polling runs while the page is visible, focused or not, at 2 s, 4 s, then
 * 10 s per job. A turn told an image is coming (`done.image_scheduled`) that
 * sees no job asks the server after 10 s and offers Retry after 30 s.
 */
export function useChatImages({ api, basePath, sessionId, workspaceId, active, enabled = true }: UseChatImagesOptions): ChatImagesApi {
  const owner = useMemo(() => ({ basePath, sessionId, workspaceId }), [basePath, sessionId, workspaceId])
  const [snapshot, setSnapshot] = useState<{ owner: typeof owner; state: ImagesState } | null>(null)
  const state = snapshot?.owner === owner ? snapshot.state : INITIAL_STATE
  const stateRef = useRef(state)
  const activeRef = useRef(active)
  const mountedRef = useRef(true)
  const adoptedRef = useRef(new WeakSet<object>())
  const checkedRef = useRef(new Set<number>())
  const recoveredRef = useRef(new Set<number>())
  const recoveryAtRef = useRef(new Map<number, number>())
  const latest = useRef({ api, owner })
  useEffect(() => {
    activeRef.current = active
    if (latest.current.owner !== owner) {
      stateRef.current = INITIAL_STATE
      adoptedRef.current = new WeakSet()
      checkedRef.current.clear()
      recoveredRef.current.clear()
      recoveryAtRef.current.clear()
    }
    latest.current = { api, owner }
  }, [api, active, owner])
  const slowTimers = useRef(new Set<number>())
  useEffect(() => {
    mountedRef.current = true
    const timers = slowTimers.current
    return () => {
      mountedRef.current = false
      for (const timer of timers) window.clearTimeout(timer)
      timers.clear()
    }
  }, [])

  const commit = useCallback((patch: Partial<Omit<ImagesState, 'views'>>) => {
    const previous = stateRef.current
    const next = { ...previous, ...patch }
    if (next.map === previous.map && next.selection === previous.selection && next.stalled === previous.stalled) return
    next.views = deriveViews(previous.views, next)
    stateRef.current = next
    setSnapshot({ owner: latest.current.owner, state: next })
  }, [])

  const applyFrame = useCallback((frame: ChatImageFrame) => {
    const current = stateRef.current
    const messageId = frame.assistant_message_id
    const entry = current.map.get(messageId)
    const startsJob = Boolean(frame.job_id) && !entry?.generations.some((generation) => generation.job_id === frame.job_id)
    // A regenerate's first frame can beat its POST answer: the store swaps the placeholder for it.
    const map = applyFrameToMap(current.map, frame)
    if (map === current.map) return
    // A new job (or a job-less failure) ends any wait and shows itself.
    const settles = startsJob || !frame.job_id
    commit({
      map,
      ...(startsJob ? { selection: without(current.selection, messageId) } : {}),
      ...(settles ? { stalled: without(current.stalled, messageId) } : {}),
    })
  }, [commit])

  const markScheduled = useCallback((assistantMessageId: number, scheduled: boolean) => {
    commit({ map: markScheduledInMap(stateRef.current.map, assistantMessageId, scheduled, Date.now()) })
  }, [commit])

  /**
   * Reads one message's images from the server listing and merges them in
   * (a union: nothing already shown is dropped). Resolves whether the read succeeded.
   */
  const lookUpImages = useCallback(async (assistantMessageId: number): Promise<boolean> => {
    const { api: client, owner: scope } = latest.current
    const { basePath: path, sessionId: session } = scope
    if (!activeRef.current || !isChatImageBasePath(path)) return false
    try {
      const generations = parseGenerations(await client.listChatMessageImages(path, session, assistantMessageId), assistantMessageId) ?? []
      if (!mountedRef.current || !activeRef.current || latest.current.owner !== scope) return false
      if (generations.length) commit({ map: mergeHydrated(stateRef.current.map, new Map([[assistantMessageId, generations]])) })
      return true
    } catch (error) {
      console.warn('Failed to look up chat images:', error)
      return false
    }
  }, [commit])

  // HTTP 202 can arrive before the job id exists. Give the listing and live
  // frames time to converge. Only a player action may retry the original id.
  const recoverSlowStart = useCallback((messageId: number, placeholderId: string, requestId: string, retry: ChatImageRegenerateOptions) => {
    const { api: client, owner: scope } = latest.current
    const { sessionId: session, basePath: path } = scope
    const deadline = Date.now() + IMAGE_START_STALL_MS
    const pending = () => mountedRef.current && latest.current.owner === scope &&
      !!stateRef.current.map.get(messageId)?.generations.some(job => job.job_id === placeholderId)
    const visible = () => pending() && activeRef.current && isPageVisible()
    const check = async () => {
      if (!pending()) return
      if (visible()) {
        if (retry.offeringRevision && isChatImageBasePath(path)) {
          const job = await receiptedGeneration(client, path, session, messageId, requestId, visible).catch(() => undefined)
          if (job && visible()) {
            commit({ map: putGeneration(stateRef.current.map, messageId, job, placeholderId) })
            return
          }
        } else {
          await lookUpImages(messageId)
        }
        if (!pending()) return
        if (Date.now() >= deadline) {
          const map = removeGeneration(stateRef.current.map, messageId, placeholderId)
          commit({ map: markStartFailure(map, messageId, {
            status: 'failed', error: { category: 'request', detail: 'Job not confirmed.' }, retry, requestId,
          }) })
          return
        }
      }
      const timer = window.setTimeout(() => {
        slowTimers.current.delete(timer)
        void check()
      }, IMAGE_RECOVERY_INTERVAL_MS)
      slowTimers.current.add(timer)
    }
    void check()
  }, [commit, lookUpImages])

  // A projection that could not read a message's images marks them unknown. The
  // chat keeps what it shows and reads that message's own list instead: once per
  // failed projection, and again (at most every IMAGE_RECOVERY_INTERVAL_MS) when
  // a later projection is adopted while the read keeps failing.
  const adoptHydrated = useCallback((turns: readonly TurnEntry[]) => {
    const now = Date.now()
    const unknown = new Set(unavailableImageMessageIds(turns))
    for (const turn of turns) {
      // A projection that read this message's images closes any earlier recovery of it.
      if (turn.type === 'ai' && turn.assistantMessageId && !unknown.has(turn.assistantMessageId)) {
        recoveredRef.current.delete(turn.assistantMessageId)
        recoveryAtRef.current.delete(turn.assistantMessageId)
      }
    }
    for (const messageId of unknown) {
      if (recoveredRef.current.has(messageId) || (recoveryAtRef.current.get(messageId) ?? 0) > now) continue
      recoveryAtRef.current.set(messageId, now + IMAGE_RECOVERY_INTERVAL_MS)
      void lookUpImages(messageId).then((read) => {
        if (read) recoveredRef.current.add(messageId)
      })
    }
    const fresh = new Map<number, readonly ChatImageGeneration[]>()
    for (const [messageId, list] of hydratedGenerationsFromTurns(turns)) {
      if (adoptedRef.current.has(list)) continue
      adoptedRef.current.add(list)
      fresh.set(messageId, list)
    }
    if (fresh.size === 0) return
    const current = stateRef.current
    const map = mergeHydrated(current.map, fresh)
    let stalled = current.stalled
    for (const messageId of fresh.keys()) stalled = without(stalled, messageId)
    commit({ map, stalled })
  }, [commit, lookUpImages])

  const select = useCallback((assistantMessageId: number, jobId: string) => {
    const current = stateRef.current
    if (!current.map.get(assistantMessageId)?.generations.some((generation) => generation.job_id === jobId)) return
    const selection = new Map(current.selection)
    selection.set(assistantMessageId, jobId)
    commit({ selection })
  }, [commit])

  // A retry can be a lost response. Consult the owner's receipt before a
  // new order, even when the active model or the account balance changed.
  const recovering = useRef(new Set<string>())
  const recover = useCallback(async (messageId: number): Promise<ChatImageRegenerateOutcome> => {
    const { api: client, owner: scope } = latest.current
    const { basePath: path, sessionId: session } = scope
    const failure = stateRef.current.map.get(messageId)?.startFailure
    const key = failure?.requestId
    if (!key || !enabled || !activeRef.current || !isChatImageBasePath(path) || recovering.current.has(key)) return 'skipped'
    const current = () => mountedRef.current && activeRef.current && latest.current.owner === scope
      && stateRef.current.map.get(messageId)?.startFailure?.requestId === key
    recovering.current.add(key)
    try {
      const job = await receiptedGeneration(client, path, session, messageId, key, current)
      if (!current()) return 'skipped'
      if (!job) return 'failed'
      const state = stateRef.current
      commit({ map: putGeneration(clearStartFailure(state.map, messageId), messageId, job),
        selection: new Map(state.selection).set(messageId, job.job_id) })
      return 'started'
    } catch (error) {
      // A positive "not found" allows a subsequent explicit retry of the
      // same id. A timeout, expired permission or unreadable receipt never does.
      if (current() && error instanceof ApiError && error.status === 404 && error.code === 'CREDIT_RECEIPT_NOT_FOUND') {
        commit({ map: markStartFailure(stateRef.current.map, messageId, {
          ...failure, requestId: undefined, retryId: key, error: { category: 'request', detail: '' },
        }) })
      }
      return 'failed'
    } finally {
      recovering.current.delete(key)
    }
  }, [commit, enabled])

  const regenerate = useCallback(async (assistantMessageId: number, options: ChatImageRegenerateOptions = {}): Promise<ChatImageRegenerateOutcome> => {
    const { api: client, owner: scope } = latest.current
    const { basePath: path, sessionId: session } = scope
    if (!enabled || !activeRef.current || !isChatImageBasePath(path) || !Number.isSafeInteger(session) || session < 1 || !Number.isSafeInteger(assistantMessageId) || assistantMessageId < 1) return 'skipped'
    const entry = stateRef.current.map.get(assistantMessageId)
    if (entry?.generations.some(job => job.job_id.startsWith(RECEIPT_JOB_PREFIX))) return 'skipped'
    if (entry?.startFailure?.requestId) return recover(assistantMessageId)
    if (!options.imageProfileId && !options.prompt?.trim()) return 'skipped'
    if (options.offeringRevision && (!options.imageProfileId || !options.profileVersion || options.maxCredits == null || options.provider)) return 'skipped'
    if ((options.subject || options.subjects) && (path !== 'character-chats' || !options.imageProfileId || options.maxCredits == null || !options.profileVersion)) return 'skipped'
    const placeholderId = (options.offeringRevision ? RECEIPT_JOB_PREFIX : LOCAL_JOB_PREFIX) + generateUUID()
    const prompt = options.prompt?.trim()
    const placeholder: ChatImageGeneration = {
      job_id: placeholderId,
      status: 'pending',
      assistant_message_id: assistantMessageId,
      assets: [],
      trigger: 'regenerate',
      ...(prompt ? { prompt, prompt_edited: true } : {}),
      ...(options.imageProfileId ? { image_profile_id: options.imageProfileId } : {}),
      ...(options.provider ? { provider: options.provider } : {}),
    }
    const current = stateRef.current
    const last = current.map.get(assistantMessageId)?.startFailure
    const previous = last?.retryId && last.retry && sameScene(last.retry, options) ? last.retryId : undefined
    const requestId = options.maxCredits != null ? previous ?? makeRequestId('mw-scene') : undefined
    commit({
      map: putGeneration(clearStartFailure(current.map, assistantMessageId), assistantMessageId, placeholder),
      selection: without(current.selection, assistantMessageId),
      stalled: without(current.stalled, assistantMessageId),
    })
    // A personal profile's key rides only this request; it is read now and never kept.
    const credentials = options.provider ? providerKeyVault.credentials(imageKeyEndpoint(options.provider)) : undefined
    const body = {
      ...(prompt ? { prompt } : {}),
      ...(options.sourceJobId ? { source_job_id: options.sourceJobId } : {}),
      ...(path === 'character-chats' && options.subject ? { subject: options.subject } : {}),
      ...(path === 'character-chats' && options.subjects ? { subjects: options.subjects } : {}),
      ...(options.imageProfileId ? { image_profile_id: options.imageProfileId } : {}),
      ...(credentials ? { credentials } : {}),
    }
    try {
      const generation = options.maxCredits === undefined
        ? await client.generateChatMessageImage(path, session, assistantMessageId, body)
        : await client.generateChatMessageImage(path, session, assistantMessageId, body, {
            maxCredits: options.maxCredits, profileVersion: options.profileVersion,
            ...(options.offeringRevision && { offeringRevision: options.offeringRevision }),
            ...(options.referenceCount !== undefined && { referenceCount: options.referenceCount }),
            ...(requestId ? { requestId } : {}),
          })
      if (!mountedRef.current || latest.current.owner !== scope) return 'started'
      if (generation) {
        commit({ map: putGeneration(stateRef.current.map, assistantMessageId, { ...generation, assistant_message_id: assistantMessageId }, placeholderId) })
      } else if (requestId) {
        recoverSlowStart(assistantMessageId, placeholderId, requestId, options)
      } else {
        // The job was slow to create; frames and the listing deliver it and take the placeholder's place.
        void lookUpImages(assistantMessageId)
      }
      return 'started'
    } catch (error) {
      if (!mountedRef.current || latest.current.owner !== scope) return 'failed'
      const latestMap = stateRef.current.map
      const withoutPlaceholder = removeGeneration(latestMap, assistantMessageId, placeholderId)
      const uncertain = error instanceof TypeError || error instanceof ApiError && (error.status === 0 || error.isTransient)
      // A socket frame may have confirmed the job while its POST response was lost.
      if (uncertain && !options.offeringRevision && withoutPlaceholder === latestMap) return 'started'
      const failure = startFailureFromError(error, options)
      if (uncertain && requestId) failure.requestId = requestId
      commit({ map: markStartFailure(withoutPlaceholder, assistantMessageId, failure) })
      return 'failed'
    } finally {
      delete (body as { credentials?: unknown }).credentials
    }
  }, [commit, enabled, lookUpImages, recover, recoverSlowStart])

  // --- polling -------------------------------------------------------------
  const visible = usePageVisible()
  // A live frame carries the identities but omits the scene prompt, terms and
  // crop revision. Fetch the authorized message listing once on completion,
  // so the details match the saved scene without reloading the whole chat.
  const lastJobs = useRef<ChatImageMap>(EMPTY_CHAT_IMAGES)
  useEffect(() => {
    if (!enabled || !active || !visible) return
    const previous = lastJobs.current
    lastJobs.current = state.map
    for (const [messageId, entry] of state.map) {
      const prior = previous.get(messageId)
      if (!prior || entry === prior) continue
      if (entry.generations.some(job => isTerminalImageStatus(job.status)
        && ((job.terms && job.credit?.status !== 'released' && job.credit?.status !== 'settled')
          || (job.operation === 'reference_to_image' && !job.image_profile_id))
        && prior.generations.some(old => old.job_id === job.job_id && !isTerminalImageStatus(old.status)))) {
        void lookUpImages(messageId)
      }
    }
  }, [enabled, active, visible, state.map, lookUpImages])

  const pendingKey = enabled ? nonTerminalJobIds(state.map).sort().join(',') : ''
  const pollsRef = useRef(new Map<string, PollState>())
  const pollTimerRef = useRef<number | null>(null)
  const wakeRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!pendingKey || !active || !visible) return
    let running = true
    const polls = pollsRef.current
    const clearTimer = () => {
      if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current)
      pollTimerRef.current = null
    }
    const tick = async () => {
      pollTimerRef.current = null
      const now = Date.now()
      for (const [jobId, poll] of polls) {
        if (!running || !isPageVisible() || !activeRef.current) break
        if (poll.inFlight || poll.nextAt > now) continue
        poll.inFlight = true
        try {
          const result = await latest.current.api.getImageJob(jobId)
          if (running && mountedRef.current && activeRef.current && result.operation !== 'image_edit') {
            commit({ map: applyJobResult(stateRef.current.map, { ...result, operation: result.operation }) })
          }
        } catch (error) {
          console.warn('Failed to poll image job:', error)
        } finally {
          poll.inFlight = false
          poll.attempts += 1
          poll.nextAt = Date.now() + IMAGE_POLL_BACKOFF_MS[Math.min(poll.attempts, IMAGE_POLL_BACKOFF_MS.length - 1)]
        }
      }
      wakeRef.current?.()
    }
    const schedule = () => {
      if (!running) return
      clearTimer()
      const now = Date.now()
      const ids = new Set(nonTerminalJobIds(stateRef.current.map))
      for (const jobId of polls.keys()) if (!ids.has(jobId)) polls.delete(jobId)
      let earliest = Number.POSITIVE_INFINITY
      for (const jobId of ids) {
        let poll = polls.get(jobId)
        if (!poll) {
          poll = { attempts: 0, nextAt: now + IMAGE_POLL_BACKOFF_MS[0], inFlight: false }
          polls.set(jobId, poll)
        }
        if (!poll.inFlight) earliest = Math.min(earliest, poll.nextAt)
      }
      if (earliest === Number.POSITIVE_INFINITY) return
      pollTimerRef.current = window.setTimeout(() => { void tick() }, Math.max(0, earliest - now))
    }
    wakeRef.current = schedule
    schedule()
    return () => {
      running = false
      if (wakeRef.current === schedule) wakeRef.current = null
      clearTimer()
    }
  }, [active, commit, pendingKey, visible])

  // --- "starting" watchdog -------------------------------------------------
  const waiting = enabled ? scheduledWithoutJob(state.map) : []
  const waitingKey = waiting.map(({ messageId, scheduledAt }) => `${messageId}:${scheduledAt}`).join(',')

  useEffect(() => {
    if (!waitingKey) return
    const timers: number[] = []
    for (const { messageId, scheduledAt } of scheduledWithoutJob(stateRef.current.map)) {
      if (!checkedRef.current.has(messageId)) {
        timers.push(window.setTimeout(() => {
          checkedRef.current.add(messageId)
          void lookUpImages(messageId)
        }, Math.max(0, scheduledAt + IMAGE_START_CHECK_MS - Date.now())))
      }
      if (!stateRef.current.stalled.has(messageId)) {
        timers.push(window.setTimeout(() => {
          const current = stateRef.current
          if (!scheduledWithoutJob(current.map).some((entry) => entry.messageId === messageId)) return
          const stalled = new Set(current.stalled)
          stalled.add(messageId)
          commit({ stalled })
        }, Math.max(0, scheduledAt + IMAGE_START_STALL_MS - Date.now())))
      }
    }
    return () => { for (const timer of timers) window.clearTimeout(timer) }
  }, [commit, lookUpImages, waitingKey])

  return { views: state.views, applyFrame, markScheduled, adoptHydrated, recover, regenerate, select }
}

export function isChatImageBasePath(value: string): value is ChatImageBasePath {
  return value === 'adventure-sessions' || value === 'character-chats'
}

/** Reads a refused request into the failure the turn shows; error text is filtered by the store. */
function startFailureFromError(error: unknown, options: ChatImageRegenerateOptions): ChatImageStartFailure {
  const profile = {
    ...(options.imageProfileId ? { image_profile_id: options.imageProfileId } : {}),
    ...(options.provider ? { provider: options.provider } : {}),
  }
  if (error instanceof ApiError) {
    const code = (error.code || '').toLowerCase()
    const status = code.includes('quota') || error.category === 'quota' || error.status === 402
      ? 'quota_exceeded' as const
      : code === 'image_generation_disabled' ? 'unavailable' as const : 'failed' as const
    return { status, error: { category: error.category || 'request', detail: error.message, ...(code ? { code } : {}) }, ...profile, retry: options }
  }
  if (error instanceof Error && error.message === 'IMAGE_CREDENTIAL_HTTPS_REQUIRED') {
    return { status: 'failed', error: { category: 'request', detail: error.message, code: 'image_credential_https_required' }, ...profile }
  }
  return { status: 'failed', error: { category: 'request', detail: 'Image generation failed.' }, ...profile, retry: options }
}

function deriveViews(previous: ReadonlyMap<number, ChatTurnImagesView>, state: Omit<ImagesState, 'views'>): ReadonlyMap<number, ChatTurnImagesView> {
  const views = new Map<number, ChatTurnImagesView>()
  for (const [messageId, entry] of state.map) {
    const view = viewFor(messageId, entry, state.selection.get(messageId), state.stalled.has(messageId))
    const prior = previous.get(messageId)
    views.set(messageId, prior && sameView(prior, view) ? prior : view)
  }
  return views
}

function viewFor(messageId: number, entry: ChatMessageImages, picked: string | undefined, stalled: boolean): ChatTurnImagesView {
  const newest = entry.generations[entry.generations.length - 1]
  const selectedJobId = picked && entry.generations.some((generation) => generation.job_id === picked) ? picked : newest?.job_id ?? null
  return {
    messageId,
    generations: entry.generations,
    selectedJobId,
    scheduled: Boolean(entry.scheduled),
    stalled: stalled && Boolean(entry.scheduled),
    ...(entry.startFailure ? { startFailure: entry.startFailure } : {}),
  }
}

function sameView(left: ChatTurnImagesView, right: ChatTurnImagesView): boolean {
  return left.generations === right.generations && left.selectedJobId === right.selectedJobId
    && left.scheduled === right.scheduled && left.stalled === right.stalled && left.startFailure === right.startFailure
}

function without<T extends ReadonlyMap<number, unknown> | ReadonlySet<number>>(collection: T, key: number): T {
  if (!collection.has(key)) return collection
  const next = collection instanceof Map ? new Map(collection) : new Set(collection as ReadonlySet<number>)
  next.delete(key)
  return next as unknown as T
}
