import { create } from 'zustand'
import type { ConversationType } from '../types/conversation'
import type { CameraCheckResult } from '../services/landmarks/cameraCheck'

interface SessionSetupState {
  conversationType: ConversationType
  sessionName: string
  // Gates whether Live Conversation is allowed to start camera detection.
  // Deliberately NOT persisted to localStorage (unlike sessionStore's
  // timer) - a real page refresh should always require going back
  // through Session Setup, so device readiness gets re-confirmed rather
  // than silently trusting a stale check from before the reload.
  isReadyToBegin: boolean
  // Latest Session Setup camera check, saved with the session.
  cameraCheck: CameraCheckResult | null
  setCameraCheck: (result: CameraCheckResult) => void
  setConversationType: (type: ConversationType) => void
  setSessionName: (name: string) => void
  beginConversation: () => void
  reset: () => void
}

export const useSessionSetupStore = create<SessionSetupState>((set) => ({
  // SignSync is deployed at a school, so every conversation is a school one.
  conversationType: 'school',
  sessionName: '',
  isReadyToBegin: false,
  cameraCheck: null,
  setCameraCheck: (result) => set({ cameraCheck: result }),
  setConversationType: (type) => set({ conversationType: type }),
  setSessionName: (name) => set({ sessionName: name }),
  beginConversation: () => set({ isReadyToBegin: true }),
  reset: () => set({ isReadyToBegin: false, sessionName: '', cameraCheck: null }),
}))
