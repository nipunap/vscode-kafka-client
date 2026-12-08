import * as assert from 'assert';
import * as sinon from 'sinon';
import * as vscode from 'vscode';
import { MessageProducerWebview } from '../../views/MessageProducerWebview';
import { Logger } from '../../infrastructure/Logger';
import { CredentialManager } from '../../infrastructure/CredentialManager';

suite('MessageProducerWebview Test Suite', () => {
    let sandbox: sinon.SinonSandbox;
    let credentialManager: CredentialManager;

    setup(() => {
        sandbox = sinon.createSandbox();
        (MessageProducerWebview as any).instance = undefined;
        const secrets = new Map<string, string>();
        credentialManager = new CredentialManager({
            get: async (key: string) => secrets.get(key),
            store: async (key: string, value: string) => {
                secrets.set(key, value);
            },
            delete: async (key: string) => {
                secrets.delete(key);
            },
            keys: async () => Array.from(secrets.keys()),
            onDidChange: new vscode.EventEmitter<vscode.SecretStorageChangeEvent>().event
        } as vscode.SecretStorage);
    });

    teardown(() => {
        sandbox.restore();
        (MessageProducerWebview as any).instance = undefined;
    });

    test('HTML includes CSP and escaped topic name', async () => {
        const clientManager = {
            produceAdvancedMessages: sandbox.stub().resolves(),
            getClusterConfig: sandbox.stub().returns(undefined)
        };
        const logger = Logger.getLogger('MessageProducerWebviewTest');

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

        const webview = MessageProducerWebview.getInstance(
            clientManager as any,
            logger,
            credentialManager
        );
        await webview.show('cluster', `topic<script>`);

        const html = mockPanel.webview.html;
        assert.ok(html.includes('Content-Security-Policy'));
        assert.ok(html.includes('&lt;script&gt;'));
        assert.ok(!html.includes('cdn.jsdelivr.net'));
    });

    test('produce message handler delegates to client manager', async () => {
        const clientManager = {
            produceAdvancedMessages: sandbox.stub().resolves(),
            getClusterConfig: sandbox.stub().returns(undefined)
        };
        const logger = Logger.getLogger('MessageProducerWebviewTest');
        let messageHandler: ((msg: any) => Promise<void>) | undefined;

        const mockPanel = {
            webview: {
                html: '',
                cspSource: 'vscode-webview://test',
                onDidReceiveMessage: (handler: any) => {
                    messageHandler = handler;
                    return { dispose: () => {} };
                },
                postMessage: sandbox.stub()
            },
            onDidDispose: sandbox.stub().returns({ dispose: () => {} }),
            reveal: sandbox.stub(),
            dispose: sandbox.stub()
        };
        sandbox.stub(vscode.window, 'createWebviewPanel').returns(mockPanel as any);

        const webview = MessageProducerWebview.getInstance(
            clientManager as any,
            logger,
            credentialManager
        );
        await webview.show('cluster', 'orders');
        assert.ok(messageHandler);

        await messageHandler!({
            command: 'produce',
            data: {
                key: 'k1',
                value: '{"ok":true}',
                headers: {},
                compression: 'none'
            }
        });

        assert.ok(clientManager.produceAdvancedMessages.calledOnce);
        assert.strictEqual(clientManager.produceAdvancedMessages.firstCall.args[0], 'cluster');
        assert.strictEqual(clientManager.produceAdvancedMessages.firstCall.args[1], 'orders');
    });
});
