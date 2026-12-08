import * as assert from 'assert';
import * as sinon from 'sinon';
import * as vscode from 'vscode';
import { MessageConsumerWebview } from '../../views/MessageConsumerWebview';
import { Logger } from '../../infrastructure/Logger';

suite('MessageConsumerWebview handlers', () => {
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
        (MessageConsumerWebview as any).instance = undefined;
    });

    teardown(() => {
        sandbox.restore();
        (MessageConsumerWebview as any).instance = undefined;
    });

    test('start/stop/clear handlers drive consumer lifecycle stubs', async () => {
        const consumer = {
            connect: sandbox.stub().resolves(),
            subscribe: sandbox.stub().resolves(),
            run: sandbox.stub().resolves(),
            disconnect: sandbox.stub().resolves(),
            pause: sandbox.stub().resolves(),
            resume: sandbox.stub().resolves(),
            stop: sandbox.stub().resolves()
        };
        const clientManager = {
            getConsumer: sandbox.stub().resolves(consumer),
            disconnectConsumer: sandbox.stub().resolves()
        };
        const logger = Logger.getLogger('MessageConsumerHandlersTest');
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

        const webview = MessageConsumerWebview.getInstance(clientManager as any, logger);
        await webview.show('cluster', 'orders');
        assert.ok(messageHandler);

        await messageHandler!({ command: 'clear' });
        await messageHandler!({ command: 'start', fromBeginning: false });
        await messageHandler!({ command: 'stop' });

        assert.ok(clientManager.getConsumer.called);
    });
});
