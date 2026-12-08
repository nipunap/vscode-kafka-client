import * as assert from 'assert';
import * as sinon from 'sinon';
import { ConsumerGroupService } from '../../services/ConsumerGroupService';

suite('ConsumerGroupService Test Suite', () => {
    let service: ConsumerGroupService;
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
        service = new ConsumerGroupService();
    });

    teardown(() => {
        sandbox.restore();
    });

    test('getConsumerGroups returns described groups with state', async () => {
        const admin = {
            listGroups: sandbox.stub().resolves({
                groups: [{ groupId: 'g1' }, { groupId: 'g2' }]
            }),
            describeGroups: sandbox.stub().resolves({
                groups: [
                    { groupId: 'g1', protocolType: 'consumer', state: 'Stable' },
                    { groupId: 'g2', protocolType: 'consumer', state: 'Empty' }
                ]
            })
        };

        const groups = await service.getConsumerGroups(admin as any);
        assert.strictEqual(groups.length, 2);
        assert.strictEqual(groups[0].state, 'Stable');
        assert.ok(admin.describeGroups.calledOnce);
    });

    test('getConsumerGroupDetails throws when group missing', async () => {
        const admin = {
            describeGroups: sandbox.stub().resolves({ groups: [] })
        };

        await assert.rejects(
            () => service.getConsumerGroupDetails(admin as any, 'missing'),
            /Consumer group not found/
        );
    });
});
