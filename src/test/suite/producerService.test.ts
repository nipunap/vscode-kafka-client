import * as assert from 'assert';
import * as sinon from 'sinon';
import { ProducerService } from '../../services/ProducerService';

suite('ProducerService Test Suite', () => {
    let service: ProducerService;
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
        service = new ProducerService();
    });

    teardown(() => {
        sandbox.restore();
    });

    test('sendMessage sends a single message', async () => {
        const producer = {
            send: sandbox.stub().resolves()
        };

        await service.sendMessage(producer as any, 'topic', 'k', 'v');
        assert.ok(producer.send.calledOnce);
        const payload = producer.send.firstCall.args[0];
        assert.strictEqual(payload.topic, 'topic');
        assert.strictEqual(payload.messages.length, 1);
        assert.ok(Buffer.isBuffer(payload.messages[0].key));
        assert.ok(Buffer.isBuffer(payload.messages[0].value));
    });

    test('sendMessages sends a batch', async () => {
        const producer = {
            send: sandbox.stub().resolves()
        };

        await service.sendMessages(producer as any, 'topic', [
            { key: 'a', value: '1' },
            { value: '2' }
        ]);

        const payload = producer.send.firstCall.args[0];
        assert.strictEqual(payload.messages.length, 2);
        assert.strictEqual(payload.messages[1].key, undefined);
    });
});
