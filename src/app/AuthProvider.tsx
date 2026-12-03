import { clearPageCache } from '@/hooks/common'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { appUrl } from '@/lib/base'
import type { Session, User } from '@supabase/supabase-js'
import { supabase, errorMessage } from '@/lib/supabase'
import { recordLogin } from '@/services/loginActivity'
import { loadOrCreateMyProfile } from '@/services/profiles'
import { disablePushForThisPhone } from '@/lib/push'
import type { Profile } from '@/types/db'

interface SignUpInput {
  email: string
  password: string
  username: string
  displayName: string
}

interface AuthApi {
  session: Session | null
  user: User | null
  profile: Profile | null
  /** True until the stored session has been restored and the profile loaded. */
  loading: boolean
  profileError: string | null
  recovering: boolean
  signUp: (input: SignUpInput) => Promise<{ needsEmailConfirmation: boolean }>
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  requestPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  resendVerification: (email: string) => Promise<void>
  /** Confirm a new account with the code from the email (type 'signup'), or start a reset with the recovery code. */
  verifyEmailCode: (email: string, code: string, purpose: 'signup' | 'recovery') => Promise<void>
  retryProfile: () => void
  setProfile: (p: Profile) => void
}

const AuthContext = createContext<AuthApi | null>(null)

const callbackUrl = () => appUrl('/auth/callback')

const PROFILE_CACHE = 'iconnecto.profileCache'
function readCachedProfile(userId: string): Profile | null {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_CACHE) || 'null') as Profile | null
    return p && p.id === userId ? p : null
  } catch { return null }
}
function writeCachedProfile(p: Profile): void {
  try { localStorage.setItem(PROFILE_CACHE, JSON.stringify(p)) } catch { /* storage full or blocked: fine */ }
}
/** Signing out removes what was kept on this phone for quick opening (profile and first feed page). */
function clearLocalCaches(): void {
  try {
    localStorage.removeItem(PROFILE_CACHE)
    for (const k of Object.keys(localStorage)) if (k.startsWith('iconnecto.feedCache.')) localStorage.removeItem(k)
  } catch { /* ignore */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [initializing, setInitializing] = useState(true)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [recovering, setRecovering] = useState(false)
  const [retryTick, setRetryTick] = useState(0)

  // Restore the persisted session on first load and follow auth changes.
  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setInitializing(false)
    }).catch(() => active && setInitializing(false))

    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      // Keep this callback synchronous: calling other Supabase methods inside it can deadlock.
      setSession(next)
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      if (event === 'SIGNED_OUT') {
        clearLocalCaches()
        setProfile(null)
        setRecovering(false)
      }
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user.id ?? null

  // Load (or safely create) the profile whenever the signed-in user changes.
  useEffect(() => {
    if (!userId) {
      setProfile(null)
      setProfileError(null)
      return
    }
    let cancelled = false
    setProfileError(null)
    // Show the last known profile at once (so opening the app does not wait for the network), then refresh it.
    const cached = readCachedProfile(userId)
    if (cached) setProfile((cur) => cur ?? cached)
    loadOrCreateMyProfile(userId)
      .then((p) => { if (cancelled) return; setProfile(p); writeCachedProfile(p); recordLogin(userId) })
      .catch((e) => !cancelled && setProfileError(errorMessage(e, 'Could not load your profile.')))
    return () => {
      cancelled = true
    }
  }, [userId, retryTick])

  const signUp = useCallback<AuthApi['signUp']>(async ({ email, password, username, displayName }) => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: callbackUrl(),
        // Read by the database trigger that creates the profile. Never used for authorization.
        data: { username, display_name: displayName.trim() || username },
      },
    })
    if (error) throw new Error(error.message)
    return { needsEmailConfirmation: !data.session }
  }, [])

  const signIn = useCallback<AuthApi['signIn']>(async (identifier, password) => {
    const id = identifier.trim()
    if (id.includes('@')) {
      const { error } = await supabase.auth.signInWithPassword({ email: id, password })
      if (error) throw new Error(error.message)
      return
    }
    // A username: the server looks up the email (it never reaches the browser) and returns a session.
    const { data, error } = await supabase.functions.invoke('login-username', { body: { username: id.replace(/^@/, ''), password } })
    if (error || !data?.access_token) {
      let code = 'invalid'
      try { const b = await (error as { context?: Response } | null)?.context?.json(); if (b?.error) code = b.error } catch { /* generic */ }
      if (code === 'not_confirmed') throw new Error('Email not confirmed. Sign in with your email address to finish verifying.')
      if (code === 'throttled') throw new Error('Too many wrong tries. Please wait 10 minutes and try again.')
      throw new Error('Invalid login credentials')
    }
    const { error: setErr } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token })
    if (setErr) throw new Error(setErr.message)
  }, [])

  const signOut = useCallback(async () => {
    await disablePushForThisPhone() // needs the session, so it runs first
    await supabase.auth.signOut()
    clearPageCache()
  }, [])

  const requestPasswordReset = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: callbackUrl() })
    if (error) throw new Error(error.message)
  }, [])

  const updatePassword = useCallback(async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw new Error(error.message)
    setRecovering(false)
  }, [])

  const resendVerification = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: callbackUrl() } })
    if (error) throw new Error(error.message)
  }, [])

  const verifyEmailCode = useCallback<AuthApi['verifyEmailCode']>(async (email, code, purpose) => {
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.replace(/\s+/g, ''), type: purpose })
    if (error) throw new Error(/expired|invalid/i.test(error.message) ? 'That code is wrong or has expired. Check it or request a new one.' : error.message)
  }, [])

  const retryProfile = useCallback(() => setRetryTick((t) => t + 1), [])

  const value = useMemo<AuthApi>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      loading: initializing || (!!userId && !profile && !profileError),
      profileError,
      recovering,
      signUp,
      signIn,
      signOut,
      requestPasswordReset,
      updatePassword,
      resendVerification,
      verifyEmailCode,
      retryProfile,
      setProfile,
    }),
    [session, profile, initializing, userId, profileError, recovering, signUp, signIn, signOut, requestPasswordReset, updatePassword, resendVerification, verifyEmailCode, retryProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

/** For screens that only render when signed in: returns the non-null profile. */
export function useMe(): Profile {
  const { profile } = useAuth()
  if (!profile) throw new Error('useMe called without a loaded profile')
  return profile
}
