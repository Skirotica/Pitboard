import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { idbStorage } from '../utils/idbStorage'

const DEFAULT_SETTINGS = {
  defaultTrack: '',
  defaultSurface: '',
  defaultClass: '',
  liveRCBaseURL: 'https://www.liverc.com',
  driverProfiles: [],
  units: 'imperial',
  theme: 'system',
  anthropicApiKey: '',
}

const uid = () => crypto.randomUUID()

export const useStore = create(
  persist(
    (set, get) => ({
      // ── Navigation ────────────────────────────────────────────────
      activeTab: 'fleet',
      setActiveTab: (tab) => set({ activeTab: tab }),

      // ── Fleet ─────────────────────────────────────────────────────
      fleet: [],
      activeCarId: null,

      addCar: (car) => {
        const id = uid()
        set(state => ({
          fleet: [...state.fleet, { ...car, id, archived: false }],
          activeCarId: state.activeCarId ?? id,
        }))
        return id
      },

      editCar: (id, updates) =>
        set(state => ({ fleet: state.fleet.map(c => c.id === id ? { ...c, ...updates } : c) })),

      archiveCar: (id) =>
        set(state => ({ fleet: state.fleet.map(c => c.id === id ? { ...c, archived: !c.archived } : c) })),

      deleteCar: (id) =>
        set(state => {
          const remaining = state.fleet.filter(c => c.id !== id)
          const newActive = state.activeCarId === id
            ? (remaining.find(c => !c.archived)?.id ?? null)
            : state.activeCarId
          return { fleet: remaining, activeCarId: newActive }
        }),

      duplicateCar: (id) => {
        const state = get()
        const original = state.fleet.find(c => c.id === id)
        if (!original) return
        const newId = uid()
        set(s => ({
          fleet: [...s.fleet, { ...original, id: newId, label: `${original.label} (copy)` }],
          sheets: { ...s.sheets, [newId]: s.sheets[id] ? JSON.parse(JSON.stringify(s.sheets[id])) : {} },
        }))
        return newId
      },

      setActiveCar: (id) => set({ activeCarId: id }),

      // ── Setup Sheets ──────────────────────────────────────────────
      sheets: {},
      setupProfiles: {},    // { [carId]: [{ id, name, createdAt, data: {...sections} }] }
      activeProfileId: {}, // { [carId]: profileId | null }

      updateSetupField: (carId, section, fieldKey, value) =>
        set(state => ({
          sheets: {
            ...state.sheets,
            [carId]: {
              ...state.sheets[carId],
              [section]: {
                ...(state.sheets[carId]?.[section] ?? {}),
                [fieldKey]: value,
              },
            },
          },
        })),

      createSetupProfile: (carId, customName) => {
        const state = get()
        const data = JSON.parse(JSON.stringify(state.sheets[carId] ?? {}))
        const track = data.track ?? {}
        const nameParts = [track.trackName, track.eventName].filter(Boolean)
        const name = customName?.trim() || (nameParts.length ? nameParts.join(' — ') : `Setup ${new Date().toLocaleDateString()}`)
        const id = uid()
        set(s => ({
          setupProfiles: {
            ...s.setupProfiles,
            [carId]: [...(s.setupProfiles[carId] ?? []), { id, name, createdAt: Date.now(), data }],
          },
          activeProfileId: { ...s.activeProfileId, [carId]: id },
        }))
        return id
      },

      loadSetupProfile: (carId, profileId) => {
        const { setupProfiles } = get()
        const profile = (setupProfiles[carId] ?? []).find(p => p.id === profileId)
        if (!profile) return
        set(s => ({
          sheets: { ...s.sheets, [carId]: JSON.parse(JSON.stringify(profile.data)) },
          activeProfileId: { ...s.activeProfileId, [carId]: profileId },
        }))
      },

      syncProfileToSheet: (carId) => {
        // Call after editing fields to keep the active profile snapshot current
        const { sheets, setupProfiles, activeProfileId } = get()
        const profileId = activeProfileId[carId]
        if (!profileId) return
        const data = JSON.parse(JSON.stringify(sheets[carId] ?? {}))
        set(s => ({
          setupProfiles: {
            ...s.setupProfiles,
            [carId]: (s.setupProfiles[carId] ?? []).map(p => p.id === profileId ? { ...p, data } : p),
          },
        }))
      },

      deleteSetupProfile: (carId, profileId) => {
        const state = get()
        const profiles = (state.setupProfiles[carId] ?? []).filter(p => p.id !== profileId)
        const wasActive = state.activeProfileId[carId] === profileId
        const newActiveId = wasActive ? (profiles[0]?.id ?? null) : state.activeProfileId[carId]
        const newActiveData = wasActive && newActiveId
          ? JSON.parse(JSON.stringify(profiles.find(p => p.id === newActiveId)?.data ?? {}))
          : null
        set(s => ({
          setupProfiles: { ...s.setupProfiles, [carId]: profiles },
          activeProfileId: { ...s.activeProfileId, [carId]: newActiveId },
          ...(newActiveData ? { sheets: { ...s.sheets, [carId]: newActiveData } } : {}),
        }))
      },

      getSetupField: (carId, section, fieldKey) => {
        const sheets = get().sheets
        return sheets[carId]?.[section]?.[fieldKey] ?? ''
      },

      // ── Result Sessions ───────────────────────────────────────────
      // Sessions are driver-owned, not car-owned. A session can be
      // optionally tagged to a car for AI setup context.
      resultSessions: [],
      activeSessionId: null,

      addResultSession: (data) => {
        const id = uid()
        const session = {
          id,
          createdAt: Date.now(),
          eventName: data.eventName || '',
          url: data.url || null,
          driverName: data.driverName || '',
          carId: data.carId || null,
          laps: data.laps || [],
          rawText: data.rawText || '',
        }
        set(state => ({
          resultSessions: [session, ...state.resultSessions],
          activeSessionId: id,
        }))
        return id
      },

      deleteResultSession: (id) =>
        set(state => {
          const remaining = state.resultSessions.filter(s => s.id !== id)
          return {
            resultSessions: remaining,
            activeSessionId: state.activeSessionId === id
              ? (remaining[0]?.id ?? null)
              : state.activeSessionId,
          }
        }),

      setActiveSession: (id) => set({ activeSessionId: id }),

      tagSessionCar: (sessionId, carId) =>
        set(state => ({
          resultSessions: state.resultSessions.map(s =>
            s.id === sessionId ? { ...s, carId: s.carId === carId ? null : carId } : s
          ),
        })),

      renameSession: (sessionId, eventName) =>
        set(state => ({
          resultSessions: state.resultSessions.map(s =>
            s.id === sessionId ? { ...s, eventName } : s
          ),
        })),

      flagLap: (sessionId, lapIndex, flag) =>
        set(state => ({
          resultSessions: state.resultSessions.map(s => {
            if (s.id !== sessionId) return s
            const laps = s.laps.map((l, i) =>
              i === lapIndex ? { ...l, flag: l.flag === flag ? null : flag } : l
            )
            return { ...s, laps }
          }),
        })),

      setLapNote: (sessionId, lapIndex, note) =>
        set(state => ({
          resultSessions: state.resultSessions.map(s => {
            if (s.id !== sessionId) return s
            const laps = s.laps.map((l, i) => i === lapIndex ? { ...l, note } : l)
            return { ...s, laps }
          }),
        })),

      // ── Post-Run QA ───────────────────────────────────────────────
      qaAnswers: {},
      qaFeedback: {},  // { [carId]: string | null }

      setQAAnswer: (carId, questionId, answer) =>
        set(state => ({
          qaAnswers: {
            ...state.qaAnswers,
            [carId]: { ...(state.qaAnswers[carId] ?? {}), [questionId]: answer },
          },
        })),

      clearQAAnswers: (carId) =>
        set(state => ({
          qaAnswers:  { ...state.qaAnswers,  [carId]: {} },
          qaFeedback: { ...state.qaFeedback, [carId]: null },
        })),

      setQAFeedback: (carId, text) =>
        set(state => ({ qaFeedback: { ...state.qaFeedback, [carId]: text } })),

      // ── Changes ───────────────────────────────────────────────────
      pendingChanges: {},

      addChanges: (carId, changes) =>
        set(state => ({
          pendingChanges: {
            ...state.pendingChanges,
            [carId]: [
              ...(state.pendingChanges[carId] ?? []),
              ...changes.map(c => ({ ...c, id: uid(), status: 'pending', timestamp: Date.now() })),
            ],
          },
        })),

      applyChange: (carId, changeId) =>
        set(state => {
          const changes = state.pendingChanges[carId] ?? []
          const change = changes.find(c => c.id === changeId)
          if (!change) return {}

          // field format: "section.fieldKey"
          const [section, fieldKey] = change.field.split('.')
          const newSheets = section && fieldKey ? {
            ...state.sheets,
            [carId]: {
              ...state.sheets[carId],
              [section]: { ...(state.sheets[carId]?.[section] ?? {}), [fieldKey]: change.to },
            },
          } : state.sheets

          return {
            pendingChanges: {
              ...state.pendingChanges,
              [carId]: changes.map(c => c.id === changeId ? { ...c, status: 'applied' } : c),
            },
            sheets: newSheets,
          }
        }),

      rejectChange: (carId, changeId) =>
        set(state => ({
          pendingChanges: {
            ...state.pendingChanges,
            [carId]: (state.pendingChanges[carId] ?? []).map(c =>
              c.id === changeId ? { ...c, status: 'rejected' } : c),
          },
        })),

      applyAllChanges: (carId) =>
        set(state => {
          const changes = state.pendingChanges[carId] ?? []
          const pending = changes.filter(c => c.status === 'pending')
          let sheets = { ...state.sheets }
          for (const ch of pending) {
            const [section, fieldKey] = ch.field.split('.')
            if (section && fieldKey) {
              sheets = {
                ...sheets,
                [carId]: {
                  ...sheets[carId],
                  [section]: { ...(sheets[carId]?.[section] ?? {}), [fieldKey]: ch.to },
                },
              }
            }
          }
          return {
            pendingChanges: {
              ...state.pendingChanges,
              [carId]: changes.map(c => c.status === 'pending' ? { ...c, status: 'applied' } : c),
            },
            sheets,
          }
        }),

      rejectAllChanges: (carId) =>
        set(state => ({
          pendingChanges: {
            ...state.pendingChanges,
            [carId]: (state.pendingChanges[carId] ?? []).map(c =>
              c.status === 'pending' ? { ...c, status: 'rejected' } : c),
          },
        })),

      clearChanges: (carId) =>
        set(state => ({ pendingChanges: { ...state.pendingChanges, [carId]: [] } })),

      pendingCount: (carId) => {
        const changes = get().pendingChanges[carId] ?? []
        return changes.filter(c => c.status === 'pending').length
      },

      // ── Chat ──────────────────────────────────────────────────────
      chatHistory: {},

      addMessage: (carId, message) =>
        set(state => ({
          chatHistory: {
            ...state.chatHistory,
            [carId]: [
              ...(state.chatHistory[carId] ?? []),
              { ...message, id: uid(), timestamp: Date.now() },
            ],
          },
        })),

      updateLastMessage: (carId, updates) =>
        set(state => {
          const history = state.chatHistory[carId] ?? []
          if (!history.length) return {}
          const updated = [...history]
          updated[updated.length - 1] = { ...updated[updated.length - 1], ...updates }
          return { chatHistory: { ...state.chatHistory, [carId]: updated } }
        }),

      clearChat: (carId) =>
        set(state => ({ chatHistory: { ...state.chatHistory, [carId]: [] } })),

      // ── Settings ──────────────────────────────────────────────────
      settings: DEFAULT_SETTINGS,

      updateSettings: (updates) =>
        set(state => ({ settings: { ...state.settings, ...updates } })),

      addDriverProfile: (profile) =>
        set(state => ({
          settings: {
            ...state.settings,
            driverProfiles: [...state.settings.driverProfiles, { ...profile, id: uid() }],
          },
        })),

      updateDriverProfile: (id, updates) =>
        set(state => ({
          settings: {
            ...state.settings,
            driverProfiles: state.settings.driverProfiles.map(p => p.id === id ? { ...p, ...updates } : p),
          },
        })),

      deleteDriverProfile: (id) =>
        set(state => ({
          settings: {
            ...state.settings,
            driverProfiles: state.settings.driverProfiles.filter(p => p.id !== id),
          },
        })),
    }),
    {
      name: 'pitboard',
      storage: createJSONStorage(() => idbStorage),
    }
  )
)
