/**
 * Escape HTML special characters for safe interpolation into HTML text/attributes.
 * Extension-host safe (no DOM). Matches webviewScripts/escapeHtml.js behavior.
 */
export function escapeHtml(text: string): string {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
