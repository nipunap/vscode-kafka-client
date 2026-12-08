import * as assert from 'assert';
import * as sinon from 'sinon';
import * as vscode from 'vscode';
import * as clusterCommands from '../../commands/clusterCommands';

suite('clusterCommands Test Suite', () => {
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
    });

    teardown(() => {
        sandbox.restore();
    });

    test('removeCluster removes after confirmation', async () => {
        const clientManager = {
            removeCluster: sandbox.stub().resolves()
        };
        const provider = {
            refresh: sandbox.stub()
        };
        sandbox.stub(vscode.window, 'showWarningMessage').resolves('Yes' as any);
        const info = sandbox.stub(vscode.window, 'showInformationMessage').resolves(undefined);

        await clusterCommands.removeCluster(
            clientManager as any,
            provider as any,
            { label: 'dev', clusterName: 'dev' }
        );

        assert.ok(clientManager.removeCluster.calledWith('dev'));
        assert.ok(provider.refresh.calledOnce);
        assert.ok(info.calledOnce);
    });

    test('removeCluster does nothing when cancelled', async () => {
        const clientManager = {
            removeCluster: sandbox.stub().resolves()
        };
        const provider = {
            refresh: sandbox.stub()
        };
        sandbox.stub(vscode.window, 'showWarningMessage').resolves('No' as any);

        await clusterCommands.removeCluster(
            clientManager as any,
            provider as any,
            { label: 'dev', clusterName: 'dev' }
        );

        assert.ok(clientManager.removeCluster.notCalled);
        assert.ok(provider.refresh.notCalled);
    });

    test('addCluster returns early when webview cancelled', async () => {
        const ClusterConnectionWebview = require('../../forms/clusterConnectionWebview').ClusterConnectionWebview;
        sandbox.stub(ClusterConnectionWebview.prototype, 'show').resolves(undefined);

        const clientManager = {
            addClusterFromConnection: sandbox.stub().resolves()
        };
        const explorer = { refresh: sandbox.stub() };
        const groups = { refresh: sandbox.stub() };

        await clusterCommands.addCluster(
            clientManager as any,
            explorer as any,
            groups as any,
            { secrets: {} } as any
        );

        assert.ok(clientManager.addClusterFromConnection.notCalled);
    });
});
