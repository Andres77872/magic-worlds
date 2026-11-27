/**
 * The Voice Studio route: the shared Fish Audio / ElevenLabs catalog and the
 * saved voices. The studio renders at once; it reads the capabilities, the
 * saved voices, the preview lines and the allowance from the shared voice data
 * itself, shows placeholders until they arrive and a retry if the read fails.
 * Nothing waits for the capabilities before the page shows.
 *
 * Root also gets the console shortcuts: create a voice, manage the catalog,
 * and manage one catalog voice (its drawer in the console).
 */
import { useContext } from 'react'
import { useAuth } from '@/app/hooks'
import { NavigationContext } from '@/app/providers/NavigationProvider'
import { VoiceStudio } from './VoiceStudio'

export function VoiceStudioPage() {
    const { user } = useAuth()
    const navigation = useContext(NavigationContext)
    const root = user?.user_type === 'root' && navigation
    const initialTab = new URLSearchParams(window.location.hash.split('?')[1]).get('view') === 'saved' ? 'saved' : 'catalog'
    return <VoiceStudio initialTab={initialTab}
        // The open tab stays in the URL, so a reload or a shared link lands on it.
        onTabChange={navigation ? (tab) => navigation.replaceHash(tab === 'saved' ? '#/voices?view=saved' : '#/voices') : undefined}
        onCreateVoice={root ? () => navigation.setPage('admin-voices', { hash: '#/admin/voices?module=create&provider=fish_audio' }) : undefined}
        onManageVoices={root ? () => navigation.setPage('admin-voices', { hash: '#/admin/voices?module=catalog' }) : undefined}
        onManageVoice={root ? (voice) => navigation.setPage('admin-voices', {
            hash: `#/admin/voices?module=catalog&voice=${encodeURIComponent(voice.voice_key)}`,
        }) : undefined} />
}
