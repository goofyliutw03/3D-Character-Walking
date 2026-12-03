const editorSelector = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

export function isEditingTarget(target: EventTarget | null, includeButtons = false): boolean {
  return !!target && 'closest' in target && typeof target.closest === 'function' &&
    !!target.closest(includeButtons ? editorSelector + ', button' : editorSelector);
}
