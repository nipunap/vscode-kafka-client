import * as assert from 'assert';
import { getWebviewCspMeta } from '../../utils/webviewCsp';

suite('webviewCsp', () => {
    test('includes Content-Security-Policy with default-src none', () => {
        const meta = getWebviewCspMeta('vscode-webview://test');
        assert.ok(meta.includes('Content-Security-Policy'));
        assert.ok(meta.includes("default-src 'none'"));
        assert.ok(meta.includes("script-src 'unsafe-inline'"));
        assert.ok(meta.includes('vscode-webview://test'));
        assert.ok(!meta.includes('cdn.jsdelivr.net'));
    });
});
