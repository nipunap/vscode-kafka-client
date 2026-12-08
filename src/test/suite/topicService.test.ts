import * as assert from 'assert';
import * as sinon from 'sinon';
import { TopicService } from '../../services/TopicService';

suite('TopicService Test Suite', () => {
    let service: TopicService;
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
        service = new TopicService();
    });

    teardown(() => {
        sandbox.restore();
    });

    test('getTopics returns listTopics result', async () => {
        const admin = {
            listTopics: sandbox.stub().resolves(['a', 'b'])
        };

        const topics = await service.getTopics(admin as any);
        assert.deepStrictEqual(topics, ['a', 'b']);
        assert.ok(admin.listTopics.calledOnce);
    });

    test('createTopic calls admin.createTopics', async () => {
        const admin = {
            createTopics: sandbox.stub().resolves()
        };

        await service.createTopic(admin as any, 'orders', 3, 2);
        assert.ok(admin.createTopics.calledOnce);
        const arg = admin.createTopics.firstCall.args[0];
        assert.strictEqual(arg.topics[0].topic, 'orders');
        assert.strictEqual(arg.topics[0].numPartitions, 3);
        assert.strictEqual(arg.topics[0].replicationFactor, 2);
    });

    test('deleteTopic calls admin.deleteTopics', async () => {
        const admin = {
            deleteTopics: sandbox.stub().resolves()
        };

        await service.deleteTopic(admin as any, 'orders');
        assert.ok(admin.deleteTopics.calledOnce);
        assert.deepStrictEqual(admin.deleteTopics.firstCall.args[0].topics, ['orders']);
    });
});
