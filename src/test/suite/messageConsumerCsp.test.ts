import * as assert from 'assert';
import * as sinon from 'sinon';
import * as vscode from 'vscode';
import { MessageConsumerWebview } from '../../views/MessageConsumerWebview';
import { KafkaClientManager } from '../../kafka/kafkaClientManager';
import { Logger } from '../../infrastructure/Logger';

suite('MessageConsumerWebview CSP', () => {
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
        (MessageConsumerWebview as any).instance = undefined;
    });

    teardown(() => {
        sandbox.restore();
        (MessageConsumerWebview as any).instance = undefined;
    });

    test('HTML includes CSP and escaped topic name', async () => {
        const clientManager = {
            getConsumer: sandbox.stub()
        } as unknown as KafkaClientManager;
        const logger = Logger.getLogger('MessageConsumerWebviewTest');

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

        const webview = MessageConsumerWebview.getInstance(clientManager, logger);
        await webview.show('cluster', `<script>alert(1)</script>`);

        const html = mockPanel.webview.html;
        assert.ok(html.includes('Content-Security-Policy'), 'Should include CSP');
        assert.ok(html.includes("default-src 'none'"), 'Should deny default sources');
        assert.ok(!html.includes('<script>alert(1)</script>'), 'Should not embed raw script topic');
        assert.ok(html.includes('&lt;script&gt;'), 'Should escape topic name in title');
        assert.ok(!html.includes('cdn.jsdelivr.net'), 'Should not load CDN scripts');
    });
});
