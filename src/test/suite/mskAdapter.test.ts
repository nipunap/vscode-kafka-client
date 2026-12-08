import * as assert from 'assert';
import { MSKAdapter } from '../../kafka/adapters/MSKAdapter';

suite('MSKAdapter Test Suite', () => {
    let adapter: MSKAdapter;

    setup(() => {
        adapter = new MSKAdapter();
    });

    suite('selectBrokerString', () => {
        test('prefers IAM broker string for AWS_MSK_IAM', () => {
            const result = (adapter as any).selectBrokerString(
                {
                    BootstrapBrokerStringSaslIam: 'iam1:9098,iam2:9098',
                    BootstrapBrokerStringTls: 'tls1:9094',
                    BootstrapBrokerString: 'plain1:9092'
                },
                'AWS_MSK_IAM'
            );
            assert.strictEqual(result, 'iam1:9098,iam2:9098');
        });

        test('prefers SCRAM broker string for SCRAM auth', () => {
            const result = (adapter as any).selectBrokerString(
                {
                    BootstrapBrokerStringSaslScram: 'scram1:9096',
                    BootstrapBrokerStringTls: 'tls1:9094'
                },
                'SCRAM-SHA-512'
            );
            assert.strictEqual(result, 'scram1:9096');
        });

        test('falls back to TLS then plaintext', () => {
            assert.strictEqual(
                (adapter as any).selectBrokerString({ BootstrapBrokerStringTls: 'tls1:9094' }, 'PLAIN'),
                'tls1:9094'
            );
            assert.strictEqual(
                (adapter as any).selectBrokerString({ BootstrapBrokerString: 'b1:9092' }, 'PLAIN'),
                'b1:9092'
            );
            assert.strictEqual(
                (adapter as any).selectBrokerString({}, 'AWS_MSK_IAM'),
                undefined
            );
        });
    });
});
