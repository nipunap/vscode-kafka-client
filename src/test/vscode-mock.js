/**
 * Minimal vscode mock for mocha unit tests outside the Extension Host.
 */
const Module = require('module');
const EventEmitter = require('events');

class MockEventEmitter extends EventEmitter {
    constructor() {
        super();
        this.event = (listener) => {
            this.on('event', listener);
            return { dispose: () => this.off('event', listener) };
        };
    }
    fire(data) {
        this.emit('event', data);
    }
}

const vscode = {
    EventEmitter: MockEventEmitter,
    TreeItem: class TreeItem {
        constructor(label, collapsibleState) {
            this.label = label;
            this.collapsibleState = collapsibleState;
        }
    },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    ThemeIcon: class ThemeIcon {
        constructor(id) {
            this.id = id;
        }
    },
    ThemeColor: class ThemeColor {
        constructor(id) {
            this.id = id;
        }
    },
    Event: undefined,
    Disposable: class Disposable {
        constructor(callOnDispose) {
            this.callOnDispose = callOnDispose;
        }
        dispose() {
            if (this.callOnDispose) {
                this.callOnDispose();
            }
        }
        static from(...disposables) {
            return new Disposable(() => disposables.forEach(d => d?.dispose?.()));
        }
    },
    env: {
        openExternal: async () => true,
        clipboard: {
            writeText: async () => undefined,
            readText: async () => ''
        }
    },
    window: {
        showInformationMessage: async () => undefined,
        showWarningMessage: async () => undefined,
        showErrorMessage: async () => undefined,
        showQuickPick: async () => undefined,
        showInputBox: async () => undefined,
        createWebviewPanel: () => ({
            webview: {
                html: '',
                cspSource: 'vscode-webview://test',
                onDidReceiveMessage: () => ({ dispose() {} }),
                postMessage: async () => true
            },
            onDidDispose: () => ({ dispose() {} }),
            reveal() {},
            dispose() {}
        }),
        createQuickPick: () => ({
            items: [],
            show() {},
            dispose() {},
            onDidAccept: () => ({ dispose() {} }),
            onDidHide: () => ({ dispose() {} })
        }),
        createOutputChannel: () => ({
            appendLine() {},
            show() {},
            dispose() {}
        }),
        withProgress: async (_opts, task) => task({ report() {} })
    },
    workspace: {
        getConfiguration: () => ({
            get: (_key, defaultValue) => defaultValue,
            update: async () => undefined
        }),
        onDidChangeConfiguration: () => ({ dispose() {} })
    },
    commands: {
        registerCommand: () => ({ dispose() {} }),
        executeCommand: async () => undefined
    },
    Uri: {
        file: (fsPath) => ({ fsPath, toString: () => fsPath }),
        parse: (value) => ({ fsPath: value, toString: () => value })
    },
    ViewColumn: { One: 1 },
    ConfigurationTarget: { Global: 1 },
    ProgressLocation: { Notification: 15 },
    StatusBarAlignment: { Left: 1, Right: 2 }
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
    if (request === 'vscode') {
        return vscode;
    }
    return originalLoad.apply(this, arguments);
};

module.exports = vscode;
