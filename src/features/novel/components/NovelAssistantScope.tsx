import { useTranslation } from 'react-i18next'
import { BookOpen, FileText, Files, TextSelect } from 'lucide-react'
import type { StoryOutline } from '@/shared/types/storyStudio.types'
import { Badge, Chip, Icon } from '@/ui/primitives'
import type { AssistantSourceSettings } from '../persistence/assistantDraftJournal'

/** What the next message reads: the selection, scene, chapter, scenes or whole novel, named as the outline names them. */
export function NovelAssistantScope({ value, story, disabled, onChange }: {
    value: AssistantSourceSettings; story: StoryOutline; disabled?: boolean
    /** Opens the choices that change it; absent where they cannot change. */
    onChange?: () => void
}) {
    const { t } = useTranslation(), text = (key: string, values?: Record<string, unknown>) => t('novelEditor.assistant.scope.' + key, values)
    const chapter = story.chapters.find(item => item.scenes.some(scene => scene.id === value.anchorSceneId))
    const scene = chapter?.scenes.find(item => item.id === value.anchorSceneId)
    const sceneTitle = scene?.title || text('untitledScene'), chapterTitle = chapter?.title || text('untitledChapter')
    const words = value.selection?.quote.trim().split(/\s+/).filter(Boolean).length ?? 0
    const [icon, label] = value.scope === 'selection' && value.selection ? [TextSelect, text('selection', { count: words, scene: sceneTitle })]
        : value.scope === 'chapter' ? [Files, text('chapter', { chapter: chapterTitle })]
            : value.scope === 'novel' ? [BookOpen, text('novel')]
                : value.scope === 'scenes' ? [Files, text('scenes', { count: new Set([value.anchorSceneId, ...value.sceneIds]).size })]
                    : [FileText, text('scene', { scene: sceneTitle })]
    const content = <><span className="sr-only">{text('label')} </span><span className="truncate">{label}</span></>
    return onChange
        ? <Chip icon={<Icon icon={icon} size={14} />} className="min-w-0 max-w-full" disabled={disabled} title={text('changeTitle')} onClick={onChange}>{content}</Chip>
        : <Badge tone="neutral" icon={<Icon icon={icon} size={14} />} className="min-w-0 max-w-full">{content}</Badge>
}
