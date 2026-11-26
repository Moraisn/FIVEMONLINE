import { NOTIFICATION_COLORS_ASSOCIATION } from "./staticData"

export const getTextColor = (type: string) => {
    return NOTIFICATION_COLORS_ASSOCIATION.find((_noti) => _noti.type === type)?.color
}

export const parseNotificationContentKeys = (content: string) => {
    if (!content) return content
    const REG = /~K\s*(\w+)/g
    const matchedArray = content.match(REG)

    if (!matchedArray) return content

    for (const matchedKey of matchedArray) {
        content = content.replace(
            REG,
            `<span class="special-key">${matchedKey}</span>`,
        )
        content = content.replace('~K', '')
    }

    return content
}

export const parseNotificationContentColors = (content: string, type: string) => {
    const color = getTextColor(type)
    const gtaColors: Record<string, string> = {
        r: '#FF4444', g: '#38DC66', b: '#44A8FF', y: '#FBD604',
        p: '#B16CEF', o: '#FF9D33', c: '#AAAAAA', u: '#111111', w: '#FFFFFF',
    }
    let open = false
    let hasSpecialColor = false
    const close = () => {
        if (!open) return ''
        open = false
        return '</span>'
    }
    // Conserver ~s / ~c (format Vision), interpréter aussi les codes GTA ~r~ / ~s~.
    const parsed = parseNotificationContentKeys(content ?? '').replace(/~([rgbypocuwsn])~|~([sc])(?!~)/gi,
        (_, gta: string | undefined, legacy: string | undefined) => {
            const code = (gta ?? legacy ?? '').toLowerCase()
            if (gta && code === 'n') return '<br />'
            const end = close()
            if ((gta && code === 's') || (!gta && code === 'c')) return end
            const fill = gta ? `linear-gradient(${gtaColors[code]}, ${gtaColors[code]})` : color
            if (!fill) return end
            hasSpecialColor = true
            open = true
            return `${end}<span class="special-color" style="--color: ${fill}">`
        })
    return { content: parsed + close(), hasSpecialColor, color }
}
