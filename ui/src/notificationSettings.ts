/**
 * Notification settings as the user sees them: anything they saved, over the defaults.
 * Settings saved by earlier versions name the "card assigned to me" option
 * `assignedToMe`; the option is `assignedMe`, so the old value is carried across.
 */
export function withDefaultNotifications<T>(
    defaults: {[key: string]: T},
    saved: {[key: string]: T} | null | undefined,
): {[key: string]: T} {
    const merged: {[key: string]: T} = {...defaults, ...(saved ?? {})}
    if (saved && saved['assignedToMe'] !== undefined && saved['assignedMe'] === undefined) {
        merged['assignedMe'] = saved['assignedToMe']
    }
    delete merged['assignedToMe']
    return merged
}
