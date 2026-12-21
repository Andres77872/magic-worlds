import { Download } from 'lucide-react'
import { ButtonLink, Icon } from '@/ui/primitives'
import type { CharaStudioTemplate } from '../charaStudioContent'

/** Link to the full-size original. The overlay and thumbnail stay in the picker. */
export function MaraDownload({ image, label }: {
    image: Pick<CharaStudioTemplate, 'src' | 'filename' | 'title'>
    label: string
}) {
    return (
        <ButtonLink href={image.src} download={image.filename} variant="secondary" size="sm"
            aria-label={`${label} · ${image.title}`} iconLeft={<Icon icon={Download} size={15} />}>
            {label}
        </ButtonLink>
    )
}
