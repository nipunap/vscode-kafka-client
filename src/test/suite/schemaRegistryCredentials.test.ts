import * as assert from 'assert';
import * as sinon from 'sinon';
import * as vscode from 'vscode';
import { CredentialManager } from '../../infrastructure/CredentialManager';
import { KafkaClientManager } from '../../kafka/kafkaClientManager';

suite('Schema Registry credential storage', () => {
    let sandbox: sinon.SinonSandbox;
    let secrets: Map<string, string>;
    let credentialManager: CredentialManager;
    let clientManager: KafkaClientManager;

    setup(() => {
        sandbox = sinon.createSandbox();
        secrets = new Map();

        const mockSecretStorage: vscode.SecretStorage = {
            get: async (key: string) => secrets.get(key),
            store: async (key: string, value: string) => {
                secrets.set(key, value);
            },
            delete: async (key: string) => {
                secrets.delete(key);
            },
            keys: async () => Array.from(secrets.keys()),
            onDidChange: new vscode.EventEmitter<vscode.SecretStorageChangeEvent>().event
        };

        credentialManager = new CredentialManager(mockSecretStorage);
        clientManager = new KafkaClientManager(credentialManager);
        sandbox.stub(clientManager as any, 'saveConfiguration').returns(undefined);
    });

    teardown(async () => {
        sandbox.restore();
        try {
            await clientManager.dispose();
        } catch {
            // ignore
        }
    });

    test('CredentialManager storeSchemaRegistryCredentials round-trips', async () => {
        await credentialManager.storeSchemaRegistryCredentials('c1', 'k', 's');
        const creds = await credentialManager.getSchemaRegistryCredentials('c1');
        assert.strictEqual(creds.apiKey, 'k');
        assert.strictEqual(creds.apiSecret, 's');
    });

    test('addClusterFromConnection stores schema secrets and clears plaintext', async () => {
        const connection: any = {
            name: 'sr-cluster',
            type: 'kafka',
            brokers: [],
            securityProtocol: 'PLAINTEXT',
            schemaRegistryType: 'confluent',
            schemaRegistryUrl: 'https://schema.example.com',
            schemaRegistryApiKey: 'key-1',
            schemaRegistryApiSecret: 'secret-1',
            saslPassword: 'sasl-pass',
            sslPassword: 'ssl-pass'
        };

        await assert.rejects(
            () => clientManager.addClusterFromConnection(connection),
            /No brokers available/
        );

        const schemaCreds = await credentialManager.getSchemaRegistryCredentials('sr-cluster');
        assert.strictEqual(schemaCreds.apiKey, 'key-1');
        assert.strictEqual(schemaCreds.apiSecret, 'secret-1');
        assert.strictEqual(await credentialManager.getPassword('sr-cluster', 'sasl'), 'sasl-pass');
        assert.strictEqual(await credentialManager.getPassword('sr-cluster', 'ssl'), 'ssl-pass');

        assert.strictEqual(connection.schemaRegistryApiKey, undefined);
        assert.strictEqual(connection.schemaRegistryApiSecret, undefined);
        assert.strictEqual(connection.saslPassword, undefined);
        assert.strictEqual(connection.sslPassword, undefined);
    });
});
