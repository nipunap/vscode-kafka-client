import * as path from 'path';
import { Logger } from '../../infrastructure/Logger';

// Set test environment flag
process.env.NODE_ENV = 'test';

// Global test flag for Logger
(global as any).IS_TEST = true;

/**
 * Native ESM dynamic import that TypeScript will not rewrite to require().
 * Needed because mocha@12+ (and some glob builds) are ESM-only while the
 * VS Code Extension Host test runner loads this file as CommonJS.
 */
function importEsm(specifier: string): Promise<any> {
    return new Function('specifier', 'return import(specifier)')(specifier) as Promise<any>;
}

export async function run(): Promise<void> {
    const mochaModule = await importEsm('mocha');
    const Mocha = mochaModule.default ?? mochaModule;
    const globModule = await importEsm('glob');
    const glob = globModule.glob ?? globModule;

    const mocha = new Mocha({
        ui: 'tdd',
        color: true,
        timeout: 10000
    });

    const testsRoot = path.resolve(__dirname, '..');

    try {
        const files: string[] = await glob('**/*.test.js', { cwd: testsRoot });
        files.forEach((f: string) => mocha.addFile(path.resolve(testsRoot, f)));

        await new Promise<void>((resolve, reject) => {
            mocha.run((failures: number) => {
                Logger.clearLoggers();
                if (failures > 0) {
                    reject(new Error(`${failures} tests failed.`));
                } else {
                    resolve();
                }
            });
        });
    } catch (err) {
        Logger.clearLoggers();
        console.error(err);
        throw err;
    }
}
