import * as assert from 'assert';
import * as sinon from 'sinon';
import * as vscode from 'vscode';
import { ClusterConnectionForm } from '../../forms/clusterConnectionForm';

suite('ClusterConnectionForm TLS defaults', () => {
    let sandbox: sinon.SinonSandbox;
    let form: ClusterConnectionForm;

    setup(() => {
        sandbox = sinon.createSandbox();
        form = new ClusterConnectionForm();
    });

    teardown(() => {
        sandbox.restore();
    });

    test('defaults to rejectUnauthorized true when user keeps verification', async () => {
        const quickPick = sandbox.stub(vscode.window, 'showQuickPick');
        quickPick.onFirstCall().resolves('No' as any);
        quickPick.onSecondCall().resolves({
            label: 'Verify certificates (recommended)',
            rejectUnauthorized: true
        } as any);

        const result = await (form as any).configureSSL();
        assert.deepStrictEqual(result, { rejectUnauthorized: true });
    });

    test('allows explicit opt-out of certificate verification', async () => {
        const quickPick = sandbox.stub(vscode.window, 'showQuickPick');
        quickPick.onFirstCall().resolves('No' as any);
        quickPick.onSecondCall().resolves({
            label: 'Disable certificate verification',
            rejectUnauthorized: false
        } as any);

        const result = await (form as any).configureSSL();
        assert.deepStrictEqual(result, { rejectUnauthorized: false });
    });

    test('does not silently default to rejectUnauthorized false', async () => {
        const quickPick = sandbox.stub(vscode.window, 'showQuickPick');
        quickPick.onFirstCall().resolves('No' as any);
        quickPick.onSecondCall().resolves(undefined);

        const result = await (form as any).configureSSL();
        assert.strictEqual(result, undefined);
    });
});
