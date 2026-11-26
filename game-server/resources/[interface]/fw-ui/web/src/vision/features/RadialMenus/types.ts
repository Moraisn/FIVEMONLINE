export type RadialMenuData = {
    elements: { name: string; icon?: string; action?: string; args?: string; onDuty?: boolean }[],
    title?: string,
    multiInterface?: boolean,
    key?: string,
    bar?: {
        crew: string,
        time: string,
        color: string,
        value: string,
        valueString: string,
        rank: string,
        image?: string,
        postAsync: {
            url: string,
            data: any,
        },
    },
    hideKey?: string,
    keyAction?: string,
    hideShortcut?: string,
    shortcut?: string;
    shortcutAction?: string;
    size?: number;
    jobs?: {
        nameLabel: string;
        rankLabel: string;
        icon?: string;
        color?: string;
        }
}
