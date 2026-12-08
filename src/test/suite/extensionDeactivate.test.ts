import * as assert from 'assert';
import * as sinon from 'sinon';
import { WebviewManager } from '../../views/WebviewManager';
import { LagMonitor } from '../../services/LagMonitor';

suite('extension deactivate cleanup components', () => {
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
        (WebviewManager as any).instance = undefined;
    });

    teardown(() => {
        sandbox.restore();
        (WebviewManager as any).instance = undefined;
    });

    test('WebviewManager.disposeAll is safe when empty and after registrations', () => {
        const manager = WebviewManager.getInstance();
        manager.disposeAll();
        assert.strictEqual(manager.getActiveCount(), 0);

        const dispose = sandbox.stub();
        manager.register('x', { dispose, isVisible: () => false } as any);
        manager.disposeAll();
        assert.ok(dispose.calledOnce);
        assert.strictEqual(manager.getActiveCount(), 0);
    });

    test('LagMonitor stop is idempotent', () => {
        const clientManager = {
            getClusters: () => [],
            getConsumerGroups: sandbox.stub()
        };
        const eventBus = {
            emit: sandbox.stub(),
            emitSync: sandbox.stub(),
            on: sandbox.stub().returns(() => undefined)
        };

        const monitor = new LagMonitor(clientManager as any, eventBus as any);
        monitor.start();
        monitor.stop();
        monitor.stop();
        assert.ok(true);
    });
});
