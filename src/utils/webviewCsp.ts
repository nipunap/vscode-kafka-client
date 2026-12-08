/**
 * Shared Content Security Policy meta tag for script-enabled webviews.
 * Uses unsafe-inline for controlled inline handlers; no external script hosts.
 */
export function getWebviewCspMeta(cspSource: string = ''): string {
    const styleSrc = cspSource
        ? `style-src ${cspSource} 'unsafe-inline'`
        : `style-src 'unsafe-inline'`;
    const imgSrc = cspSource
        ? `img-src ${cspSource} data: https:`
        : `img-src data: https:`;
    const fontSrc = cspSource
        ? `font-src ${cspSource}`
        : `font-src 'self'`;

    return `<meta http-equiv="Content-Security-Policy"
                  content="default-src 'none';
                           ${styleSrc};
                           script-src 'unsafe-inline';
                           ${imgSrc};
                           ${fontSrc};">`;
}
