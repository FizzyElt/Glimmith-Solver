export function isEditingText(target: EventTarget | null) {
    return (
        target instanceof HTMLElement &&
        (target.matches("input, textarea, select") || target.isContentEditable)
    );
}
