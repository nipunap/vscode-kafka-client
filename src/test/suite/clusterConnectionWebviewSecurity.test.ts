import * as assert from 'assert';
import * as sinon from 'sinon';
import * as vscode from 'vscode';
import { ClusterConnectionWebview } from '../../forms/clusterConnectionWebview';

suite('ClusterConnectionWebview security', () => {
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
    });

    teardown(() => {
        sandbox.restore();
    });

    test('HTML includes CSP meta tag', () => {
        const context = {
            extensionUri: vscode.Uri.file('/tmp'),
            secrets: {
                get: async () => undefined,
                store: async () => undefined,
                delete: async () => undefined
            }
        } as unknown as vscode.ExtensionContext;

        const mockPanel = {
            webview: {
                html: '',
                cspSource: 'vscode-webview://test',
                onDidReceiveMessage: sandbox.stub().returns({ dispose: () => {} }),
                postMessage: sandbox.stub()
            },
            onDidDispose: sandbox.stub().returns({ dispose: () => {} }),
            reveal: sandbox.stub(),
            dispose: sandbox.stub()
        };
        sandbox.stub(vscode.window, 'createWebviewPanel').returns(mockPanel as any);

        const webview = new ClusterConnectionWebview(context);
        // Trigger HTML generation via private method if show is async/heavy
        const html = (webview as any).getHtmlContent();
        assert.ok(html.includes('Content-Security-Policy'));
        assert.ok(html.includes("default-src 'none'"));
        assert.ok(html.includes('createElement'), 'Should build MSK cluster options via DOM APIs');
        assert.ok(!html.includes('cdn.jsdelivr.net'));
    });
});
