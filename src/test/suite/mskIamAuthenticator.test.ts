import * as assert from 'assert';
import * as sinon from 'sinon';
import { MSKIAMAuthenticator } from '../../kafka/mskIamAuthenticator';

suite('MSKIAMAuthenticator Test Suite', () => {
    let sandbox: sinon.SinonSandbox;
    let authenticator: MSKIAMAuthenticator;

    setup(() => {
        sandbox = sinon.createSandbox();
        authenticator = new MSKIAMAuthenticator('us-east-1', 'default');
    });

    teardown(() => {
        sandbox.restore();
    });

    test('caches token and reuses until expiry', async () => {
        const internal = sandbox.stub(authenticator as any, 'generateTokenInternal').callsFake(async () => {
            (authenticator as any).cachedToken = {
                token: 'msk-token-value',
                expiresAt: Date.now() + 14 * 60 * 1000
            };
            return { username: 'msk-token-value', password: 'msk-token-value' };
        });

        const first = await authenticator.generateAuthToken();
        const second = await authenticator.generateAuthToken();

        assert.strictEqual(first.password, 'msk-token-value');
        assert.strictEqual(second.password, 'msk-token-value');
        assert.strictEqual(internal.callCount, 1);
    });

    test('regenerates when cached token expired', async () => {
        (authenticator as any).cachedToken = {
            token: 'old-token',
            expiresAt: Date.now() - 1000
        };

        const internal = sandbox.stub(authenticator as any, 'generateTokenInternal').resolves({
            username: 'new-token',
            password: 'new-token'
        });

        const result = await authenticator.generateAuthToken();
        assert.strictEqual(result.password, 'new-token');
        assert.ok(internal.calledOnce);
    });
});
