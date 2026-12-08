import * as assert from 'assert';
import { escapeHtml } from '../../utils/htmlEscape';

suite('htmlEscape / BaseWebview.escapeHtml', () => {
    test('should encode script tags and ampersands', () => {
        const input = '<script>alert(1)</script>';
        const result = escapeHtml(input);
        assert.strictEqual(result, '&lt;script&gt;alert(1)&lt;/script&gt;');
        assert.ok(!result.includes('<script>'));
    });

    test('should encode ampersands', () => {
        assert.strictEqual(escapeHtml('A & B'), 'A &amp; B');
    });

    test('should encode single and double quotes', () => {
        assert.strictEqual(escapeHtml(`foo'bar"baz`), 'foo&#039;bar&quot;baz');
    });

    test('should encode attribute breakout payloads', () => {
        const payload = `'><img src=x onerror=alert(1)>`;
        const result = escapeHtml(payload);
        assert.ok(!result.includes('<img'));
        assert.ok(result.includes('&lt;img'));
        assert.ok(result.includes('&#039;'));
    });
});
