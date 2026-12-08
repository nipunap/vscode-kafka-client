import * as assert from 'assert';
import * as sinon from 'sinon';
import * as vscode from 'vscode';
import { CommandRegistry, CommandDefinition } from '../../commands/commandRegistry';
import { EventBus } from '../../infrastructure/EventBus';
import { Logger } from '../../infrastructure/Logger';

suite('CommandRegistry Test Suite', () => {
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
    });

    teardown(() => {
        sandbox.restore();
    });

    test('registerAll registers commands and emits events on success', async () => {
        const subscriptions: vscode.Disposable[] = [];
        const extensionContext = {
            subscriptions
        } as unknown as vscode.ExtensionContext;

        const eventBus = new EventBus();
        const emitSpy = sandbox.spy(eventBus, 'emitSync');
        const handlers: Record<string, (...args: any[]) => any> = {};

        sandbox.stub(vscode.commands, 'registerCommand').callsFake((id: string, handler: any) => {
            handlers[id] = handler;
            return { dispose: () => {} } as vscode.Disposable;
        });

        const commandContext: any = {
            clientManager: {},
            eventBus,
            credentialManager: {},
            extensionContext,
            providers: {},
            treeViews: {},
            logger: Logger.getLogger('CommandRegistryTest')
        };

        const registry = new CommandRegistry(extensionContext, commandContext);
        const definitions: CommandDefinition[] = [
            {
                id: 'kafka.testCommand',
                handler: async () => undefined,
                emitEvent: 'TEST_EVENT'
            }
        ];

        registry.registerAll(definitions);
        assert.strictEqual(subscriptions.length, 1);
        assert.ok(handlers['kafka.testCommand']);

        await handlers['kafka.testCommand']();
        assert.ok(emitSpy.calledWith('TEST_EVENT'));
    });

    test('swallows handler errors without rethrowing', async () => {
        const extensionContext = {
            subscriptions: [] as vscode.Disposable[]
        } as unknown as vscode.ExtensionContext;

        const handlers: Record<string, (...args: any[]) => any> = {};
        sandbox.stub(vscode.commands, 'registerCommand').callsFake((id: string, handler: any) => {
            handlers[id] = handler;
            return { dispose: () => {} } as vscode.Disposable;
        });

        const registry = new CommandRegistry(extensionContext, {
            clientManager: {},
            eventBus: new EventBus(),
            credentialManager: {},
            extensionContext,
            providers: {},
            treeViews: {},
            logger: Logger.getLogger('CommandRegistryTest')
        } as any);

        registry.register({
            id: 'kafka.failing',
            handler: async () => {
                throw new Error('boom');
            }
        });

        await handlers['kafka.failing']();
    });
});
