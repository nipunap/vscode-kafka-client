import * as assert from 'assert';
import * as sinon from 'sinon';
import { WebviewManager } from '../../views/WebviewManager';

suite('WebviewManager Test Suite', () => {
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
        (WebviewManager as any).instance = undefined;
    });

    teardown(() => {
        sandbox.restore();
        (WebviewManager as any).instance = undefined;
    });

    test('register replaces existing webview and disposeAll clears all', () => {
        const manager = WebviewManager.getInstance();
        const first = {
            dispose: sandbox.stub(),
            isVisible: () => true
        };
        const second = {
            dispose: sandbox.stub(),
            isVisible: () => false
        };

        manager.register('panel-a', first as any);
        manager.register('panel-a', second as any);
        assert.ok(first.dispose.calledOnce, 'Should dispose replaced webview');
        assert.strictEqual(manager.getActiveCount(), 1);

        manager.register('panel-b', {
            dispose: sandbox.stub(),
            isVisible: () => true
        } as any);
        assert.strictEqual(manager.getActiveCount(), 2);

        manager.disposeAll();
        assert.strictEqual(manager.getActiveCount(), 0);
        assert.ok(second.dispose.calledOnce);
    });
});
