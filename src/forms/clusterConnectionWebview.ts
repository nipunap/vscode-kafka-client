import * as vscode from 'vscode';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import * as ini from 'ini';
import { ClusterConnection } from './clusterConnectionForm';
import { sanitizeBrokerList } from '../utils/validators';
import { getWebviewCspMeta } from '../utils/webviewCsp';

interface AWSProfile {
    name: string;
    hasCredentials: boolean;
    expiresAt?: Date;
    isExpired?: boolean;
}

interface MSKCluster {
    clusterName: string;
    clusterArn: string;
    state: string;
    clusterType: string;
}

export class ClusterConnectionWebview {
    private panel: vscode.WebviewPanel | undefined;
    private context: vscode.ExtensionContext;
    private resolvePromise: ((value: ClusterConnection | undefined) => void) | undefined;

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
    }

    async show(): Promise<ClusterConnection | undefined> {
        // Create webview panel
        this.panel = vscode.window.createWebviewPanel(
            'kafkaClusterForm',
            'Add Kafka Cluster',
            vscode.ViewColumn.One,
            {
                enableScripts: true,
                retainContextWhenHidden: true
            }
        );

        // Set HTML content
        this.panel.webview.html = this.getHtmlContent();

        // Handle messages from webview
        this.panel.webview.onDidReceiveMessage(
            async (message) => {
                await this.handleMessage(message);
            },
            undefined,
            this.context.subscriptions
        );

        // Wait for form submission or cancellation
        return new Promise<ClusterConnection | undefined>((resolve) => {
            this.resolvePromise = resolve;

            // Handle panel disposal
            this.panel!.onDidDispose(() => {
                if (this.resolvePromise) {
                    this.resolvePromise(undefined);
                }
            });
        });
    }

    private async handleMessage(message: any) {
        switch (message.command) {
            case 'getProfiles':
                const profiles = await this.getAWSProfiles();
                this.panel?.webview.postMessage({
                    command: 'profilesLoaded',
                    profiles: profiles.map(p => ({
                        name: p.name,
                        status: this.getProfileStatus(p)
                    }))
                });
                break;

            case 'listClusters':
                await this.listMSKClusters(message.profile, message.region, message.assumeRoleArn, message.authType);
                break;

            case 'reloadProfiles':
                const reloadedProfiles = await this.getAWSProfiles();
                this.panel?.webview.postMessage({
                    command: 'profilesLoaded',
                    profiles: reloadedProfiles.map(p => ({
                        name: p.name,
                        status: this.getProfileStatus(p)
                    }))
                });
                break;

            case 'submit':
                const connection = this.buildConnection(message.data);
                if (this.resolvePromise) {
                    this.resolvePromise(connection);
                }
                this.panel?.dispose();
                break;

            case 'cancel':
                if (this.resolvePromise) {
                    this.resolvePromise(undefined);
                }
                this.panel?.dispose();
                break;
        }
    }

    private buildConnection(data: any): ClusterConnection {
        const connection: ClusterConnection = {
            name: data.name,
            type: data.type,
            securityProtocol: 'PLAINTEXT'
        };

        if (data.type === 'kafka') {
            // Validate and sanitize broker addresses (throws error if invalid)
            connection.brokers = sanitizeBrokerList(data.brokers);
            connection.securityProtocol = data.securityProtocol;

            if (data.securityProtocol.includes('SASL')) {
                connection.saslMechanism = data.saslMechanism;
                connection.saslUsername = data.saslUsername;
                connection.saslPassword = data.saslPassword;
            }

            if (data.securityProtocol.includes('SSL') || data.securityProtocol === 'SSL') {
                connection.sslCaFile = data.sslCaFile;
                connection.sslCertFile = data.sslCertFile;
                connection.sslKeyFile = data.sslKeyFile;
                connection.sslPassword = data.sslPassword;
                connection.rejectUnauthorized = data.rejectUnauthorized !== false;
            }
        } else if (data.type === 'msk') {
            connection.region = data.region;
            connection.clusterArn = data.clusterArn;
            connection.awsProfile = data.awsProfile;
            connection.assumeRoleArn = data.assumeRoleArn || undefined;

            if (data.authMethod === 'iam') {
                connection.securityProtocol = 'SASL_SSL';
                connection.saslMechanism = 'AWS_MSK_IAM';
            } else if (data.authMethod === 'sasl_scram') {
                connection.securityProtocol = 'SASL_SSL';
                connection.saslMechanism = 'SCRAM-SHA-512';
                connection.saslUsername = data.saslUsername;
                connection.saslPassword = data.saslPassword;
            } else {
                connection.securityProtocol = 'SSL';
            }
        }

        // Schema Registry configuration (applies to both Kafka and MSK)
        if (data.schemaRegistryType) {
            connection.schemaRegistryType = data.schemaRegistryType;
            
            if (data.schemaRegistryType === 'confluent') {
                connection.schemaRegistryUrl = data.schemaRegistryUrl;
                if (data.schemaRegistryApiKey) {
                    connection.schemaRegistryApiKey = data.schemaRegistryApiKey;
                    connection.schemaRegistryApiSecret = data.schemaRegistryApiSecret;
                }
            } else if (data.schemaRegistryType === 'aws-glue') {
                connection.glueRegistryName = data.glueRegistryName;
                connection.glueRegion = data.glueRegion;
            }
        }

        return connection;
    }

    private async getAWSProfiles(): Promise<AWSProfile[]> {
        const profiles: AWSProfile[] = [];
        const credentialsPath = path.join(os.homedir(), '.aws', 'credentials');

        if (!fs.existsSync(credentialsPath)) {
            return profiles;
        }

        try {
            const credentialsContent = fs.readFileSync(credentialsPath, 'utf-8');
            const credentialsData = ini.parse(credentialsContent);

            for (const profileName in credentialsData) {
                const profileData = credentialsData[profileName];

                const profile: AWSProfile = {
                    name: profileName,
                    hasCredentials: !!(profileData.aws_access_key_id && profileData.aws_secret_access_key)
                };

                if (profileData.x_security_token_expires) {
                    try {
                        const expiresAt = new Date(profileData.x_security_token_expires);
                        if (!isNaN(expiresAt.getTime())) {
                            profile.expiresAt = expiresAt;
                            profile.isExpired = expiresAt < new Date();
                        }
                    } catch (_error) {
                        // Ignore parse errors
                    }
                }

                profiles.push(profile);
            }
        } catch (error) {
            console.error('Failed to read AWS credentials:', error);
        }

        profiles.sort((a, b) => {
            if (a.name === 'default') {return -1;}
            if (b.name === 'default') {return 1;}
            if (a.isExpired && !b.isExpired) {return 1;}
            if (!a.isExpired && b.isExpired) {return -1;}
            return a.name.localeCompare(b.name);
        });

        return profiles;
    }

    private getProfileStatus(profile: AWSProfile): string {
        if (!profile.hasCredentials) {
            return '⚠️ No credentials';
        } else if (profile.isExpired) {
            return '🔴 Expired';
        } else if (profile.expiresAt) {
            const now = new Date();
            const minutesLeft = Math.floor((profile.expiresAt.getTime() - now.getTime()) / (1000 * 60));

            if (minutesLeft < 0) {
                return '🔴 Expired';
            } else if (minutesLeft < 15) {
                // Critical: Less than 15 minutes - about to expire
                return `🔴 ${minutesLeft}m left`;
            } else if (minutesLeft < 60) {
                // Warning: 15-59 minutes - expiring soon
                return `🟡 ${minutesLeft}m left`;
            } else if (minutesLeft < 1440) { // Less than 24 hours
                const hoursLeft = Math.floor(minutesLeft / 60);
                const remainingMinutes = minutesLeft % 60;
                return `🟡 ${hoursLeft}h ${remainingMinutes}m left`;
            } else {
                const daysLeft = Math.floor(minutesLeft / 1440);
                return `🟢 ${daysLeft} day${daysLeft > 1 ? 's' : ''} left`;
            }
        }
        return '🟢 Active';
    }

    private async listMSKClusters(profile: string, region: string, assumeRoleArn?: string, authType?: string) {
        try {
            const { KafkaClient, ListClustersV2Command } = require('@aws-sdk/client-kafka');
            const { STSClient, AssumeRoleCommand } = require('@aws-sdk/client-sts');
            const { fromIni } = require('@aws-sdk/credential-providers');

            let credentials;

            if (assumeRoleArn) {
                const baseCredentials = fromIni({ profile });
                const stsClient = new STSClient({ region, credentials: baseCredentials });
                const assumeRoleResponse = await stsClient.send(new AssumeRoleCommand({
                    RoleArn: assumeRoleArn,
                    RoleSessionName: 'vscode-kafka-extension'
                }));

                if (!assumeRoleResponse.Credentials) {
                    throw new Error('Failed to assume role');
                }

                credentials = {
                    accessKeyId: assumeRoleResponse.Credentials.AccessKeyId!,
                    secretAccessKey: assumeRoleResponse.Credentials.SecretAccessKey!,
                    sessionToken: assumeRoleResponse.Credentials.SessionToken
                };
            } else {
                credentials = fromIni({ profile });
            }

            const kafkaClient = new KafkaClient({ region, credentials });
            const clusters: MSKCluster[] = [];
            let nextToken: string | undefined;

            do {
                const response = await kafkaClient.send(new ListClustersV2Command({
                    NextToken: nextToken,
                    MaxResults: 100
                }));

                if (response.ClusterInfoList) {
                    for (const cluster of response.ClusterInfoList) {
                        clusters.push({
                            clusterName: cluster.ClusterName || 'Unknown',
                            clusterArn: cluster.ClusterArn || '',
                            state: cluster.State || 'UNKNOWN',
                            clusterType: cluster.ClusterType || 'PROVISIONED'
                        });
                    }
                }

                nextToken = response.NextToken;
            } while (nextToken);

            this.panel?.webview.postMessage({
                command: 'clustersLoaded',
                clusters: clusters,
                authType: authType || 'iam'
            });
        } catch (error: any) {
            this.panel?.webview.postMessage({
                command: 'error',
                message: `Failed to list clusters: ${error?.message || error}`
            });
        }
    }

    private getHtmlContent(): string {
        const csp = getWebviewCspMeta(this.panel?.webview.cspSource || '');
        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    ${csp}
    <title>Add Kafka Cluster</title>
    <style>
        body {
            padding: 20px;
            color: var(--vscode-foreground);
            font-family: var(--vscode-font-family);
            font-size: var(--vscode-font-size);
        }

        .form-section {
            margin-bottom: 25px;
            padding: 15px;
            border: 1px solid var(--vscode-panel-border);
            border-radius: 4px;
            background: var(--vscode-editor-background);
        }

        .form-section h3 {
            margin-top: 0;
            color: var(--vscode-foreground);
            font-size: 14px;
            font-weight: 600;
        }

        .form-group {
            margin-bottom: 15px;
        }

        label {
            display: block;
            margin-bottom: 4px;
            font-size: 13px;
            color: var(--vscode-foreground);
        }

        input[type="text"],
        input[type="password"],
        select,
        textarea {
            width: 100%;
            padding: 6px 8px;
            background: var(--vscode-input-background);
            color: var(--vscode-input-foreground);
            border: 1px solid var(--vscode-input-border);
            border-radius: 2px;
            font-family: var(--vscode-font-family);
            font-size: 13px;
            box-sizing: border-box;
        }

        input:focus,
        select:focus,
        textarea:focus {
            outline: 1px solid var(--vscode-focusBorder);
            outline-offset: -1px;
        }

        button {
            padding: 6px 14px;
            background: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            border-radius: 2px;
            cursor: pointer;
            font-size: 13px;
            margin-right: 8px;
        }

        button:hover {
            background: var(--vscode-button-hoverBackground);
        }

        button.secondary {
            background: var(--vscode-button-secondaryBackground);
            color: var(--vscode-button-secondaryForeground);
        }

        button.secondary:hover {
            background: var(--vscode-button-secondaryHoverBackground);
        }

        .hidden {
            display: none;
        }

        .button-group {
            margin-top: 20px;
            padding-top: 20px;
            border-top: 1px solid var(--vscode-panel-border);
        }

        .help-text {
            font-size: 12px;
            color: var(--vscode-descriptionForeground);
            margin-top: 4px;
        }

        .status-badge {
            display: inline-block;
            margin-left: 8px;
            font-size: 11px;
            padding: 2px 6px;
            border-radius: 2px;
            background: var(--vscode-badge-background);
            color: var(--vscode-badge-foreground);
        }

        .loading {
            color: var(--vscode-descriptionForeground);
            font-style: italic;
        }

        .error {
            color: var(--vscode-errorForeground);
            padding: 8px;
            background: var(--vscode-inputValidation-errorBackground);
            border: 1px solid var(--vscode-inputValidation-errorBorder);
            border-radius: 2px;
            margin-top: 8px;
        }

        .cluster-option {
            padding: 8px;
            margin: 4px 0;
            border: 1px solid var(--vscode-panel-border);
            border-radius: 2px;
            cursor: pointer;
        }

        .cluster-option:hover {
            background: var(--vscode-list-hoverBackground);
        }

        .cluster-option.selected {
            background: var(--vscode-list-activeSelectionBackground);
            border-color: var(--vscode-focusBorder);
        }

        .info-banner {
            background: var(--vscode-textBlockQuote-background);
            border-left: 4px solid var(--vscode-textLink-foreground);
            padding: 12px;
            margin-bottom: 20px;
            border-radius: 2px;
            font-size: 13px;
            line-height: 1.5;
        }

        .info-banner strong {
            color: var(--vscode-textLink-foreground);
        }

        .section-header {
            margin-top: 24px;
            margin-bottom: 12px;
            padding-top: 16px;
            border-top: 1px solid var(--vscode-panel-border);
        }

        .section-header h4 {
            margin: 0 0 4px 0;
            color: var(--vscode-foreground);
            font-size: 14px;
            font-weight: 600;
        }

        .section-header .help-text {
            margin-top: 4px;
            font-style: italic;
        }
    </style>
</head>
<body>
    <h2>Add Kafka Cluster Connection</h2>

    <form id="clusterForm">
        <!-- Basic Info -->
        <div class="form-section">
            <h3>Basic Information</h3>

            <div class="form-group">
                <label for="clusterType">Cluster Type *</label>
                <select id="clusterType" required>
                    <option value="">-- Select Type --</option>
                    <option value="kafka">Apache Kafka</option>
                    <option value="msk">AWS MSK</option>
                </select>
            </div>

            <div class="form-group">
                <label for="name">Connection Name *</label>
                <input type="text" id="name" required placeholder="my-kafka-cluster">
                <div class="help-text">A friendly name for this connection</div>
            </div>
        </div>

        <!-- Kafka Section -->
        <div id="kafkaSection" class="form-section hidden">
            <h3>Kafka Configuration</h3>

            <div class="form-group">
                <label for="brokers">Bootstrap Servers *</label>
                <input type="text" id="brokers" placeholder="localhost:9092,localhost:9093">
                <div class="help-text">Comma-separated list of broker addresses</div>
            </div>

            <div class="form-group">
                <label for="securityProtocol">Security Protocol</label>
                <select id="securityProtocol">
                    <option value="PLAINTEXT">PLAINTEXT</option>
                    <option value="SSL">SSL</option>
                    <option value="SASL_PLAINTEXT">SASL_PLAINTEXT</option>
                    <option value="SASL_SSL">SASL_SSL</option>
                </select>
            </div>

            <div id="saslSection" class="hidden">
                <div class="form-group">
                    <label for="saslMechanism">SASL Mechanism</label>
                    <select id="saslMechanism">
                        <option value="PLAIN">PLAIN</option>
                        <option value="SCRAM-SHA-256">SCRAM-SHA-256</option>
                        <option value="SCRAM-SHA-512">SCRAM-SHA-512</option>
                    </select>
                </div>

                <div class="form-group">
                    <label for="saslUsername">Username</label>
                    <input type="text" id="saslUsername">
                </div>

                <div class="form-group">
                    <label for="saslPassword">Password</label>
                    <input type="password" id="saslPassword">
                </div>
            </div>

            <div id="sslSection" class="hidden">
                <div class="form-group">
                    <label for="sslCaFile">CA Certificate Path</label>
                    <input type="text" id="sslCaFile" placeholder="/path/to/ca-cert.pem">
                </div>

                <div class="form-group">
                    <label for="sslCertFile">Client Certificate Path</label>
                    <input type="text" id="sslCertFile" placeholder="/path/to/client-cert.pem">
                </div>

                <div class="form-group">
                    <label for="sslKeyFile">Client Key Path</label>
                    <input type="text" id="sslKeyFile" placeholder="/path/to/client-key.pem">
                </div>

                <div class="form-group">
                    <label for="sslPassword">Key Password</label>
                    <input type="password" id="sslPassword">
                </div>
            </div>
        </div>

        <!-- MSK Section -->
        <div id="mskSection" class="form-section hidden">
            <h3>AWS MSK Configuration</h3>

            <div class="form-group">
                <label for="authMethod">Authentication Method *</label>
                <select id="authMethod">
                    <option value="">-- Select Method --</option>
                    <option value="iam">IAM</option>
                    <option value="sasl_scram">SASL/SCRAM</option>
                    <option value="tls">TLS</option>
                </select>
            </div>

            <div id="mskIamSection" class="hidden">
                <div class="form-group">
                    <label for="awsProfile">AWS Profile *</label>
                    <select id="awsProfile">
                        <option value="">Loading profiles...</option>
                    </select>
                </div>

                <div class="form-group">
                    <label>
                        <input type="checkbox" id="useAssumeRole">
                        Assume IAM Role
                    </label>
                </div>

                <div id="assumeRoleSection" class="hidden form-group">
                    <label for="assumeRoleArn">Role ARN</label>
                    <input type="text" id="assumeRoleArn" placeholder="arn:aws:iam::123456789012:role/MyRole">
                </div>

                <div class="form-group">
                    <label for="region">AWS Region *</label>
                    <select id="region">
                        <option value="">-- Select Region --</option>
                        <option value="us-east-1">us-east-1</option>
                        <option value="us-east-2">us-east-2</option>
                        <option value="us-west-1">us-west-1</option>
                        <option value="us-west-2">us-west-2</option>
                        <option value="eu-west-1">eu-west-1</option>
                        <option value="eu-west-2">eu-west-2</option>
                        <option value="eu-west-3">eu-west-3</option>
                        <option value="eu-central-1">eu-central-1</option>
                        <option value="ap-south-1">ap-south-1</option>
                        <option value="ap-southeast-1">ap-southeast-1</option>
                        <option value="ap-southeast-2">ap-southeast-2</option>
                        <option value="ap-northeast-1">ap-northeast-1</option>
                        <option value="ap-northeast-2">ap-northeast-2</option>
                        <option value="sa-east-1">sa-east-1</option>
                        <option value="ca-central-1">ca-central-1</option>
                    </select>
                </div>

                <div class="form-group">
                    <button type="button" id="discoverClusters" class="secondary">
                        Discover Clusters
                    </button>
                    <span id="discoverStatus"></span>
                </div>

                <div id="clusterList" class="hidden">
                    <label>Select Cluster *</label>
                    <div id="clusters"></div>
                </div>

                <div class="form-group">
                    <label for="clusterArn">Or Enter Cluster ARN Manually</label>
                    <input type="text" id="clusterArn" placeholder="arn:aws:kafka:region:account:cluster/...">
                </div>
            </div>

            <div id="mskScramSection" class="hidden">
                <div class="form-group">
                    <label for="mskScramProfile">AWS Profile *</label>
                    <select id="mskScramProfile">
                        <option value="">Loading profiles...</option>
                    </select>
                    <div class="help-text">AWS profile for cluster discovery</div>
                </div>

                <div class="form-group">
                    <label for="mskRegion">AWS Region *</label>
                    <select id="mskRegion">
                        <option value="">-- Select Region --</option>
                        <option value="us-east-1">us-east-1</option>
                        <option value="us-east-2">us-east-2</option>
                        <option value="us-west-1">us-west-1</option>
                        <option value="us-west-2">us-west-2</option>
                        <option value="eu-west-1">eu-west-1</option>
                        <option value="eu-west-2">eu-west-2</option>
                        <option value="eu-west-3">eu-west-3</option>
                        <option value="eu-central-1">eu-central-1</option>
                        <option value="ap-south-1">ap-south-1</option>
                        <option value="ap-southeast-1">ap-southeast-1</option>
                        <option value="ap-southeast-2">ap-southeast-2</option>
                        <option value="ap-northeast-1">ap-northeast-1</option>
                        <option value="ap-northeast-2">ap-northeast-2</option>
                        <option value="sa-east-1">sa-east-1</option>
                        <option value="ca-central-1">ca-central-1</option>
                    </select>
                </div>

                <div class="form-group">
                    <button type="button" id="discoverScramClusters" class="secondary">
                        Discover Clusters
                    </button>
                    <span id="discoverScramStatus"></span>
                </div>

                <div id="scramClusterList" class="hidden">
                    <label>Select Cluster *</label>
                    <div id="scramClusters"></div>
                </div>

                <div class="form-group">
                    <label for="mskClusterArn">Or Enter Cluster ARN Manually</label>
                    <input type="text" id="mskClusterArn" placeholder="arn:aws:kafka:region:account:cluster/...">
                </div>

                <div class="form-group">
                    <label for="mskUsername">Username *</label>
                    <input type="text" id="mskUsername">
                </div>

                <div class="form-group">
                    <label for="mskPassword">Password *</label>
                    <input type="password" id="mskPassword">
                </div>
            </div>

            <div id="mskTlsSection" class="hidden">
                <div class="info-banner">
                    <strong>ℹ️ AWS MSK TLS Connection</strong><br>
                    AWS MSK uses port 9094 for TLS connections and includes built-in public certificates.<br>
                    Client certificates are <strong>only required</strong> if you've configured mutual TLS (mTLS) authentication.
                </div>

                <div class="form-group">
                    <label for="mskTlsProfile">AWS Profile *</label>
                    <select id="mskTlsProfile">
                        <option value="">Loading profiles...</option>
                    </select>
                    <div class="help-text">AWS profile for cluster discovery and API access</div>
                </div>

                <div class="form-group">
                    <label for="mskTlsRegion">AWS Region *</label>
                    <select id="mskTlsRegion">
                        <option value="">-- Select Region --</option>
                        <option value="us-east-1">us-east-1</option>
                        <option value="us-east-2">us-east-2</option>
                        <option value="us-west-1">us-west-1</option>
                        <option value="us-west-2">us-west-2</option>
                        <option value="eu-west-1">eu-west-1</option>
                        <option value="eu-west-2">eu-west-2</option>
                        <option value="eu-west-3">eu-west-3</option>
                        <option value="eu-central-1">eu-central-1</option>
                        <option value="ap-south-1">ap-south-1</option>
                        <option value="ap-southeast-1">ap-southeast-1</option>
                        <option value="ap-southeast-2">ap-southeast-2</option>
                        <option value="ap-northeast-1">ap-northeast-1</option>
                        <option value="ap-northeast-2">ap-northeast-2</option>
                        <option value="sa-east-1">sa-east-1</option>
                        <option value="ca-central-1">ca-central-1</option>
                    </select>
                </div>

                <div class="form-group">
                    <button type="button" id="discoverTlsClusters" class="secondary">
                        Discover Clusters
                    </button>
                    <span id="discoverTlsStatus"></span>
                </div>

                <div id="tlsClusterList" class="hidden">
                    <label>Select Cluster *</label>
                    <div id="tlsClusters"></div>
                </div>

                <div class="form-group">
                    <label for="mskTlsClusterArn">Or Enter Cluster ARN Manually</label>
                    <input type="text" id="mskTlsClusterArn" placeholder="arn:aws:kafka:region:account:cluster/...">
                    <div class="help-text">MSK cluster ARN (bootstrap brokers will use port 9094 for TLS)</div>
                </div>

                <div class="section-header">
                    <h4>Client Certificates (Optional - Only for Mutual TLS)</h4>
                    <div class="help-text">Leave these empty for standard AWS MSK TLS connections. AWS provides public certificates automatically.</div>
                </div>

                <div class="form-group">
                    <label for="mskTlsCaFile">CA Certificate Path</label>
                    <input type="text" id="mskTlsCaFile" placeholder="/path/to/ca-cert.pem">
                    <div class="help-text">Optional: Custom CA certificate (not needed for AWS MSK)</div>
                </div>

                <div class="form-group">
                    <label for="mskTlsCertFile">Client Certificate Path</label>
                    <input type="text" id="mskTlsCertFile" placeholder="/path/to/client-cert.pem">
                    <div class="help-text">Optional: Only required if mutual TLS (mTLS) is configured</div>
                </div>

                <div class="form-group">
                    <label for="mskTlsKeyFile">Client Key Path</label>
                    <input type="text" id="mskTlsKeyFile" placeholder="/path/to/client-key.pem">
                    <div class="help-text">Optional: Private key for client certificate</div>
                </div>

                <div class="form-group">
                    <label for="mskTlsKeyPassword">Key Password</label>
                    <input type="password" id="mskTlsKeyPassword">
                    <div class="help-text">Optional: Password if your private key is encrypted</div>
                </div>
            </div>
        </div>

        <!-- Schema Registry Configuration -->
        <div class="form-section">
            <h3>Schema Registry (Optional)</h3>
            
            <div class="form-group">
                <label for="schemaRegistryType">Schema Registry Type</label>
                <select id="schemaRegistryType">
                    <option value="">-- None --</option>
                    <option value="confluent">Confluent Schema Registry</option>
                    <option value="aws-glue">AWS Glue Schema Registry</option>
                </select>
                <div class="help-text">Select schema registry type for this cluster</div>
            </div>

            <!-- Confluent Schema Registry Fields -->
            <div id="confluentSchemaFields" class="hidden">
                <div class="form-group">
                    <label for="schemaRegistryUrl">Schema Registry URL *</label>
                    <input type="text" id="schemaRegistryUrl" placeholder="https://schema-registry.example.com:8081">
                    <div class="help-text">Must use HTTPS for security</div>
                </div>

                <div class="form-group">
                    <label for="schemaRegistryApiKey">API Key (Optional)</label>
                    <input type="text" id="schemaRegistryApiKey" placeholder="API Key">
                    <div class="help-text">Leave empty if no authentication required</div>
                </div>

                <div class="form-group">
                    <label for="schemaRegistryApiSecret">API Secret (Optional)</label>
                    <input type="password" id="schemaRegistryApiSecret" placeholder="API Secret">
                    <div class="help-text">Required if API Key is provided</div>
                </div>
            </div>

            <!-- AWS Glue Schema Registry Fields -->
            <div id="glueSchemaFields" class="hidden">
                <div class="form-group">
                    <label for="glueRegistryName">Registry Name *</label>
                    <input type="text" id="glueRegistryName" placeholder="default-registry" value="default-registry">
                    <div class="help-text">AWS Glue Schema Registry name</div>
                </div>

                <div class="form-group">
                    <label for="glueRegion">AWS Region *</label>
                    <input type="text" id="glueRegion" placeholder="us-east-1">
                    <div class="help-text">AWS region for Glue Schema Registry (e.g., us-east-1)</div>
                </div>
            </div>
        </div>

        <div class="button-group">
            <button type="submit">Connect</button>
            <button type="button" id="cancelBtn" class="secondary">Cancel</button>
        </div>
    </form>

    <script>
        const vscode = acquireVsCodeApi();

        // Load AWS profiles when page loads
        vscode.postMessage({ command: 'getProfiles' });

        // Handle cluster type change
        document.getElementById('clusterType').addEventListener('change', (e) => {
            const type = e.target.value;
            document.getElementById('kafkaSection').classList.toggle('hidden', type !== 'kafka');
            document.getElementById('mskSection').classList.toggle('hidden', type !== 'msk');
        });

        // Handle security protocol change
        document.getElementById('securityProtocol').addEventListener('change', (e) => {
            const protocol = e.target.value;
            document.getElementById('saslSection').classList.toggle('hidden', !protocol.includes('SASL'));
            document.getElementById('sslSection').classList.toggle('hidden', !protocol.includes('SSL') && protocol !== 'SSL');
        });

        // Handle auth method change
        document.getElementById('authMethod').addEventListener('change', (e) => {
            const method = e.target.value;
            document.getElementById('mskIamSection').classList.toggle('hidden', method !== 'iam');
            document.getElementById('mskScramSection').classList.toggle('hidden', method !== 'sasl_scram');
            document.getElementById('mskTlsSection').classList.toggle('hidden', method !== 'tls');

            // Reload AWS profiles with current credential status when auth method changes
            if (method === 'iam' || method === 'sasl_scram' || method === 'tls') {
                reloadAWSProfiles();
            }
        });

        // Handle assume role checkbox
        document.getElementById('useAssumeRole').addEventListener('change', (e) => {
            document.getElementById('assumeRoleSection').classList.toggle('hidden', !e.target.checked);
        });

        // Handle schema registry type change
        document.getElementById('schemaRegistryType').addEventListener('change', (e) => {
            const type = e.target.value;
            document.getElementById('confluentSchemaFields').classList.toggle('hidden', type !== 'confluent');
            document.getElementById('glueSchemaFields').classList.toggle('hidden', type !== 'aws-glue');
        });

        // Discover clusters button (IAM)
        document.getElementById('discoverClusters').addEventListener('click', () => {
            const profile = document.getElementById('awsProfile').value;
            const region = document.getElementById('region').value;
            const assumeRoleArn = document.getElementById('useAssumeRole').checked
                ? document.getElementById('assumeRoleArn').value
                : undefined;

            if (!profile || !region) {
                alert('Please select profile and region first');
                return;
            }

            document.getElementById('discoverStatus').textContent = 'Discovering...';
            document.getElementById('discoverStatus').className = 'loading';

            vscode.postMessage({
                command: 'listClusters',
                profile,
                region,
                assumeRoleArn,
                authType: 'iam'
            });
        });

        // Discover clusters button (SASL/SCRAM)
        document.getElementById('discoverScramClusters').addEventListener('click', () => {
            const profile = document.getElementById('mskScramProfile').value;
            const region = document.getElementById('mskRegion').value;

            if (!profile || !region) {
                alert('Please select profile and region first');
                return;
            }

            document.getElementById('discoverScramStatus').textContent = 'Discovering...';
            document.getElementById('discoverScramStatus').className = 'loading';

            vscode.postMessage({
                command: 'listClusters',
                profile,
                region,
                authType: 'sasl_scram'
            });
        });

        // Discover clusters button (TLS)
        document.getElementById('discoverTlsClusters').addEventListener('click', () => {
            const profile = document.getElementById('mskTlsProfile').value;
            const region = document.getElementById('mskTlsRegion').value;

            if (!profile || !region) {
                alert('Please select profile and region first');
                return;
            }

            document.getElementById('discoverTlsStatus').textContent = 'Discovering...';
            document.getElementById('discoverTlsStatus').className = 'loading';

            vscode.postMessage({
                command: 'listClusters',
                profile,
                region,
                authType: 'tls'
            });
        });

        // Broker validation function
        function validateBrokerAddress(broker) {
            const trimmed = broker.trim();
            if (!trimmed) return 'Broker address cannot be empty';

            // Check for dangerous characters (using RegExp constructor to avoid escaping issues)
            const dangerousChars = new RegExp('[\\\\r\\\\n\\\\0@/?#]');
            if (dangerousChars.test(trimmed)) {
                return 'Broker address contains invalid characters';
            }

            // Must be host:port
            const parts = trimmed.split(':');
            if (parts.length !== 2) {
                return 'Broker must be in format host:port';
            }

            const [host, portStr] = parts;
            if (!host || host.length === 0) return 'Host cannot be empty';

            // Validate host format (using RegExp constructor to avoid escaping issues)
            const hostnameRegex = new RegExp('^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\\\\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)*$');
            const ipv4Regex = new RegExp('^(\\\\d{1,3}\\\\.){3}\\\\d{1,3}$');
            const ipv6Regex = new RegExp('^\\\\[([0-9a-fA-F:]+)\\\\]$');

            if (!hostnameRegex.test(host) && !ipv4Regex.test(host) && !ipv6Regex.test(host)) {
                return 'Invalid host format';
            }

            if (!portStr || portStr.length === 0) return 'Port cannot be empty';

            const port = parseInt(portStr, 10);
            if (isNaN(port) || portStr !== port.toString()) {
                return 'Port must be a valid number';
            }

            if (port < 1 || port > 65535) {
                return 'Port must be between 1 and 65535';
            }

            return null; // Valid
        }

        // Form submission
        document.getElementById('clusterForm').addEventListener('submit', (e) => {
            e.preventDefault();

            const type = document.getElementById('clusterType').value;
            const data = {
                name: document.getElementById('name').value,
                type: type
            };

            if (type === 'kafka') {
                const brokersValue = document.getElementById('brokers').value;

                // Validate brokers before submitting
                const brokers = brokersValue.split(',').map(b => b.trim()).filter(b => b.length > 0);
                if (brokers.length === 0) {
                    alert('At least one broker is required');
                    return;
                }

                for (const broker of brokers) {
                    const error = validateBrokerAddress(broker);
                    if (error) {
                        alert('Invalid broker "' + broker + '": ' + error);
                        return;
                    }
                }

                data.brokers = brokersValue;
                data.securityProtocol = document.getElementById('securityProtocol').value;
                data.saslMechanism = document.getElementById('saslMechanism').value;
                data.saslUsername = document.getElementById('saslUsername').value;
                data.saslPassword = document.getElementById('saslPassword').value;
                data.sslCaFile = document.getElementById('sslCaFile').value;
                data.sslCertFile = document.getElementById('sslCertFile').value;
                data.sslKeyFile = document.getElementById('sslKeyFile').value;
                data.sslPassword = document.getElementById('sslPassword').value;
            } else if (type === 'msk') {
                data.authMethod = document.getElementById('authMethod').value;

                if (data.authMethod === 'iam') {
                    data.awsProfile = document.getElementById('awsProfile').value;
                    data.region = document.getElementById('region').value;
                    data.clusterArn = document.getElementById('clusterArn').value;
                    if (document.getElementById('useAssumeRole').checked) {
                        data.assumeRoleArn = document.getElementById('assumeRoleArn').value;
                    }
                } else if (data.authMethod === 'sasl_scram') {
                    data.awsProfile = document.getElementById('mskScramProfile').value;
                    data.region = document.getElementById('mskRegion').value;
                    data.clusterArn = document.getElementById('mskClusterArn').value;
                    data.saslUsername = document.getElementById('mskUsername').value;
                    data.saslPassword = document.getElementById('mskPassword').value;
                } else if (data.authMethod === 'tls') {
                    data.awsProfile = document.getElementById('mskTlsProfile').value;
                    data.region = document.getElementById('mskTlsRegion').value;
                    data.clusterArn = document.getElementById('mskTlsClusterArn').value;
                    data.sslCaFile = document.getElementById('mskTlsCaFile').value;
                    data.sslCertFile = document.getElementById('mskTlsCertFile').value;
                    data.sslKeyFile = document.getElementById('mskTlsKeyFile').value;
                    data.sslPassword = document.getElementById('mskTlsKeyPassword').value;
                }
            }

            // Schema Registry configuration (applies to both Kafka and MSK)
            const schemaRegistryType = document.getElementById('schemaRegistryType').value;
            if (schemaRegistryType) {
                data.schemaRegistryType = schemaRegistryType;
                
                if (schemaRegistryType === 'confluent') {
                    const schemaUrl = document.getElementById('schemaRegistryUrl').value;
                    if (!schemaUrl) {
                        alert('Schema Registry URL is required for Confluent Schema Registry');
                        return;
                    }
                    if (!schemaUrl.startsWith('https://')) {
                        alert('Schema Registry URL must use HTTPS for security');
                        return;
                    }
                    data.schemaRegistryUrl = schemaUrl;
                    data.schemaRegistryApiKey = document.getElementById('schemaRegistryApiKey').value;
                    data.schemaRegistryApiSecret = document.getElementById('schemaRegistryApiSecret').value;
                } else if (schemaRegistryType === 'aws-glue') {
                    const registryName = document.getElementById('glueRegistryName').value;
                    const region = document.getElementById('glueRegion').value;
                    if (!registryName) {
                        alert('Registry Name is required for AWS Glue Schema Registry');
                        return;
                    }
                    if (!region) {
                        alert('AWS Region is required for AWS Glue Schema Registry');
                        return;
                    }
                    data.glueRegistryName = registryName;
                    data.glueRegion = region;
                }
            }

            vscode.postMessage({
                command: 'submit',
                data: data
            });
        });

        // Cancel button
        document.getElementById('cancelBtn').addEventListener('click', () => {
            vscode.postMessage({ command: 'cancel' });
        });

        // Function to reload AWS profiles with current credential status
        function reloadAWSProfiles() {
            vscode.postMessage({
                command: 'reloadProfiles'
            });
        }

        // Handle messages from extension
        window.addEventListener('message', event => {
            const message = event.data;

            switch (message.command) {
                case 'profilesLoaded':
                    // Populate all three profile selectors
                    ['awsProfile', 'mskScramProfile', 'mskTlsProfile'].forEach(selectId => {
                        const profileSelect = document.getElementById(selectId);
                        profileSelect.innerHTML = '<option value="">-- Select Profile --</option>';
                        message.profiles.forEach(p => {
                            const option = document.createElement('option');
                            option.value = p.name;
                            option.textContent = p.name + ' ' + p.status;
                            profileSelect.appendChild(option);
                        });
                    });
                    break;

                case 'clustersLoaded':
                    // Determine which auth type based on message
                    const authType = message.authType || 'iam'; // default to iam for backward compatibility

                    let statusId, listId, listContainerId, arnInputId;
                    if (authType === 'sasl_scram') {
                        statusId = 'discoverScramStatus';
                        listId = 'scramClusters';
                        listContainerId = 'scramClusterList';
                        arnInputId = 'mskClusterArn';
                    } else if (authType === 'tls') {
                        statusId = 'discoverTlsStatus';
                        listId = 'tlsClusters';
                        listContainerId = 'tlsClusterList';
                        arnInputId = 'mskTlsClusterArn';
                    } else { // iam
                        statusId = 'discoverStatus';
                        listId = 'clusters';
                        listContainerId = 'clusterList';
                        arnInputId = 'clusterArn';
                    }

                    document.getElementById(statusId).textContent =
                        message.clusters.length + ' clusters found';
                    document.getElementById(statusId).className = '';

                    const clusterList = document.getElementById(listId);
                    clusterList.innerHTML = '';

                    message.clusters.forEach(cluster => {
                        const div = document.createElement('div');
                        div.className = 'cluster-option';

                        const nameEl = document.createElement('strong');
                        nameEl.textContent = cluster.clusterName || '';
                        const badge = document.createElement('span');
                        badge.className = 'status-badge';
                        badge.textContent = cluster.state || '';
                        const meta = document.createElement('small');
                        meta.textContent = (cluster.clusterType || '') + ' - ' + (cluster.clusterArn || '');

                        div.appendChild(nameEl);
                        div.appendChild(badge);
                        div.appendChild(document.createElement('br'));
                        div.appendChild(meta);

                        div.onclick = () => {
                            // Clear selection in this list only
                            clusterList.querySelectorAll('.cluster-option').forEach(el =>
                                el.classList.remove('selected'));
                            div.classList.add('selected');
                            document.getElementById(arnInputId).value = cluster.clusterArn;
                        };
                        clusterList.appendChild(div);
                    });

                    document.getElementById(listContainerId).classList.remove('hidden');
                    break;

                case 'error':
                    {
                        const statusEl = document.getElementById('discoverStatus');
                        statusEl.textContent = '';
                        const err = document.createElement('div');
                        err.className = 'error';
                        err.textContent = message.message || 'Unknown error';
                        statusEl.appendChild(err);
                    }
                    break;
            }
        });
    </script>
</body>
</html>`;
    }
}
