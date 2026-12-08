import * as assert from 'assert';
import * as sinon from 'sinon';
import { BrokerService } from '../../services/BrokerService';

suite('BrokerService Test Suite', () => {
    let service: BrokerService;
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
        service = new BrokerService();
    });

    teardown(() => {
        sandbox.restore();
    });

    test('getBrokers returns cluster brokers', async () => {
        const brokers = [{ nodeId: 1, host: 'localhost', port: 9092 }];
        const admin = {
            describeCluster: sandbox.stub().resolves({ brokers })
        };

        const result = await service.getBrokers(admin as any);
        assert.deepStrictEqual(result, brokers);
    });

    test('getBrokerConfig throws when resource missing', async () => {
        const admin = {
            describeConfigs: sandbox.stub().resolves({ resources: [] })
        };

        await assert.rejects(
            () => service.getBrokerConfig(admin as any, 1),
            /Broker configuration not found/
        );
    });
});
